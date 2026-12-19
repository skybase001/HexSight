import asyncio
import time
from datetime import datetime, timezone
from backend.app.clients.cito import CitoError
from backend.app.services.normalizer import number


class ScheduleService:
    """Shared cache prevents each browser from spending an upstream request."""
    def __init__(self, client, refresh_seconds=86400):
        self.client = client
        self.refresh_seconds = refresh_seconds
        self.lock = asyncio.Lock()
        self.cached = None
        self.expires = 0
        self.live_lock = asyncio.Lock()
        self.live_cached = None
        self.live_expires = 0

    async def live(self):
        async with self.live_lock:
            if self.live_cached is not None and time.monotonic() < self.live_expires:
                return self.live_cached
            body = await self.client.live()
            rows = body.get('data', body) if isinstance(body, dict) else body
            if isinstance(rows, dict):
                rows = rows.get('matches', rows.get('items'))
            if not isinstance(rows, list):
                raise CitoError('schema', '直播列表响应结构异常')
            items = [_live_item(row) for row in rows if isinstance(row, dict)]
            items = [item for item in items if item['matchId'] or item['gameId']]
            if rows and not items:
                raise CitoError('schema', '直播列表缺少可识别的比赛 ID')
            self.live_cached = {'items': items}
            self.live_expires = time.monotonic() + 30
            return self.live_cached

    async def get(self):
        async with self.lock:
            if self.cached is not None and time.monotonic() < self.expires:
                return self.cached
            body = await self.client.upcoming()
            rows = body.get('data')
            if not isinstance(rows, list):
                raise CitoError('schema', '赛程响应结构异常')
            items = []
            for row in rows:
                if not isinstance(row, dict) or not row.get('matchId'):
                    continue
                if str(row.get('state', 'unstarted')).lower() not in ('unstarted', 'upcoming', 'scheduled'):
                    continue
                item = {k: row.get(k) for k in ('matchId', 'gameId', 'startTime', 'leagueName', 'leagueSlug', 'tournamentName', 'blockName', 'strategy')}
                for key in ('team1', 'team2'):
                    team = row.get(key) or {}
                    item[key] = {k: team.get(k) for k in ('name', 'code', 'slug', 'logoUrl')}
                items.append(item)
            items.sort(key=lambda item: item.get('startTime') or '9999')
            self.cached = {'items': items, 'fetchedAt': datetime.now(timezone.utc).isoformat(),
                           'refreshSeconds': self.refresh_seconds, 'hours': 336}
            self.expires = time.monotonic() + self.refresh_seconds
            return self.cached


def _label(value):
    if isinstance(value, dict):
        value = value.get('name') or value.get('code')
    return value.strip() if isinstance(value, str) else None


def _live_item(row):
    def identifier(value):
        return str(value).strip() if type(value) in (str, int) else None

    game = row.get('currentGame')
    current = game if isinstance(game, dict) else {}
    strategy = row.get('strategy')
    if isinstance(strategy, dict):
        count = strategy.get('count')
        strategy = f'Bo{count}' if isinstance(count, int) else None
    item = {
        'matchId': identifier(row.get('matchId')),
        'gameId': identifier(row.get('gameId') or row.get('currentGameId') or current.get('gameId')),
        'league': _label(row.get('leagueName') or row.get('league')),
        'stage': _label(row.get('stage') or row.get('blockName') or row.get('tournamentName')),
        'format': _label(row.get('format') or strategy),
        'game': number(row.get('gameNumber', current.get('number', row.get('game', game)))),
        'seconds': number(row.get('gameTime', row.get('seconds', current.get('gameTime')))),
        'leader': _label(row.get('goldLeader') or row.get('leader')),
        'lead': number(row.get('goldLead', row.get('lead'))),
    }
    for i in (1, 2):
        key = f'team{i}'
        team = row.get(key)
        info = team if isinstance(team, dict) else {}
        item[key] = _label(team) or _label(row.get(key + 'Name'))
        item[f'score{i}'] = number(row.get(key + 'Score', row.get(f'score{i}', info.get('score'))))
        item[f'gold{i}'] = number(row.get(key + 'Gold', row.get(f'gold{i}', info.get('gold'))))
    return item
