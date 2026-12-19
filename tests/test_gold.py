import httpx
import pytest

from backend.app.clients.cito import CitoClient, CitoError
from backend.app.main import create_app
from backend.app.services.gold import gold_points


async def test_postgame_chart(settings):
    game = 'lol-game-115548128963037570'

    def respond(request):
        assert request.url.path == f'/api/v1/lol/games/{game}/postgame'
        return httpx.Response(200, json={'gameId': game, 'timeline': [
            {'timestamp': 410000, 'eventType': 'DRAGON', 'side': 'red', 'objectiveType': 'cloud'},
        ], 'goldGraph': [
            {'timestamp': 60000, 'blueGold': 2530, 'redGold': 2505},
            {'timestamp': 0, 'blueGold': 2500, 'redGold': 2500},
            {'timestamp': 120000, 'blueGold': None, 'redGold': 4100},
            {'timestamp': 1380000, 'blueGold': 37305, 'redGold': 50057},
            {'timestamp': 1380000, 'blueGold': 37944, 'redGold': 52846},
        ]})

    client = CitoClient(settings, transport=httpx.MockTransport(respond))
    app = create_app(settings, client=client)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url='http://test'
    ) as api:
        response = await api.get(f'/api/games/{game}/postgame')
        assert response.status_code == 200
        assert response.json()['events'][0]['seconds'] == 410
        assert response.json()['items'] == [
            {'seconds': 0, 'blue': 2500, 'red': 2500, 'diff': 0},
            {'seconds': 60, 'blue': 2530, 'red': 2505, 'diff': 25},
            {'seconds': 1380, 'blue': 37944, 'red': 52846, 'diff': -14902},
        ]


def test_postgame_no_graph():
    assert gold_points({'data': {'timeline': [{'timestamp': 1000}]}}, 'test') == []
    assert gold_points({'dataQuality': {'goldGraphAvailable': False}, 'goldGraph': [{}]}, 'test') == []


@pytest.mark.parametrize('bad', [{'gameId': 'other'}, {'goldGraph': [{}]}, {'goldGraph': {}}])
def test_postgame_rejects_bad_data(bad):
    with pytest.raises(CitoError):
        gold_points(bad, 'test')


def test_postgame_events_preserve_simultaneous_kills_and_sort():
    from backend.app.services.postgame import postgame_data

    kill = dict(timestamp=944000, eventType='CHAMPION_KILL', side='red', teamSlug='dk', playerName='Smash')
    body = {'data': {'timeline': [
        {**kill, 'victimName': 'Cuzz'}, {**kill, 'victimName': 'Career'},
        dict(timestamp=410000, eventType='DRAGON', side='red', objectiveType='cloud'),
        None, {'eventType': 'TOWER', 'side': 'blue'},
    ]}}
    result = postgame_data(body, 'test')
    assert result['items'] == []
    dragon, first, second = result['events']
    assert dragon['seconds'] == 410 and dragon['objectiveType'] == 'cloud'
    assert first['seconds'] == second['seconds'] == 944
    assert [first['victimName'], second['victimName']] == ['Cuzz', 'Career']
    body['data']['dataQuality'] = {'timelineAvailable': False}
    assert postgame_data(body, 'test')['events'] == []
