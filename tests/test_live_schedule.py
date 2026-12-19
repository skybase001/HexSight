import asyncio
from unittest.mock import AsyncMock

import httpx
import pytest

from backend.app.clients.cito import CitoClient
from backend.app.main import create_app
from backend.app.services.schedule import ScheduleService


async def test_live_endpoint(settings):
    def respond(request):
        assert request.url.path == '/api/v1/lol/live'
        return httpx.Response(200, json={'data': [
            {'matchId': 117682372771174405, 'gameId': 'test-1', 'leagueName': 'Demo',
             'blockName': 'Final', 'strategy': {'type': 'bestOf', 'count': 3},
             'team1': {'name': 'Blue', 'score': 0, 'gold': 5000}, 'team2': 'Red',
             'team2Score': 1, 'team2Gold': 5100, 'gameNumber': 2, 'gameTime': 0},
            {'matchId': 'pending'}, {'gameId': 'game-only'}, None,
        ]})

    client = CitoClient(settings, transport=httpx.MockTransport(respond))
    app = create_app(settings, client=client)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url='http://test'
    ) as api:
        response = await api.get('/api/schedule/live')
        assert response.status_code == 200
        first, pending, game = response.json()['items']
        assert first == {
            'matchId': '117682372771174405', 'gameId': 'test-1', 'league': 'Demo',
            'stage': 'Final', 'format': 'Bo3', 'team1': 'Blue', 'team2': 'Red',
            'score1': 0, 'score2': 1, 'gold1': 5000, 'gold2': 5100,
            'game': 2, 'seconds': 0, 'lead': None, 'leader': None,
        }
        assert pending['gameId'] is None and game['matchId'] is None
        assert client.budget.used == 1


@pytest.mark.parametrize('bad,code', [
    (httpx.Response(403), 'permission'),
    (httpx.Response(200, json={'data': {}}), 'schema'),
    (httpx.Response(200, json={'data': [{'bad': True}]}), 'schema'),
])
async def test_live_failure_and_recovery(settings, bad, code):
    responses = iter([bad, httpx.Response(200, json={'data': []})])
    client = CitoClient(settings, transport=httpx.MockTransport(lambda request: next(responses)))
    app = create_app(settings, client=client)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url='http://test'
    ) as api:
        response = await api.get('/api/schedule/live')
        assert response.status_code == 502 and response.json()['detail']['code'] == code
        assert (await api.get('/api/schedule/live')).json() == {'items': []}


async def test_live_cache_is_independent_and_expires():
    client = AsyncMock()
    client.live.side_effect = [[], {'data': {'matches': [{'matchId': 'live'}]}}]
    client.upcoming.return_value = {'data': [{'matchId': 'later'}]}
    service = ScheduleService(client)
    await service.get()
    results = await asyncio.gather(*(service.live() for _ in range(5)))
    assert results == [{'items': []}] * 5
    client.live.assert_awaited_once()
    service.live_expires = 0
    assert (await service.live())['items'][0]['matchId'] == 'live'
    assert (await service.get())['items'][0]['matchId'] == 'later'


async def test_live_demo(settings):
    settings.demo_mode = True
    app = create_app(settings)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url='http://test'
    ) as api:
        assert (await api.get('/api/schedule/live')).json() == {'items': []}
        assert app.state.client.budget.used == 0
