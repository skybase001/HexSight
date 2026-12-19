from backend.app.clients.cito import CitoError
from backend.app.services.gold import graph_points, validated_data
from backend.app.services.normalizer import number, text


def match_events(data: dict) -> list[dict]:
    quality = data.get('dataQuality')
    if isinstance(quality, dict) and quality.get('timelineAvailable') is False:
        return []
    timeline = data.get('timeline')
    if not isinstance(timeline, list):
        return []
    events = []
    for row in timeline:
        if not isinstance(row, dict):
            continue
        timestamp = number(row.get('timestamp'))
        kind = text(row.get('eventType'))
        if timestamp is None or not kind or row.get('side') not in ('blue', 'red'):
            continue
        events.append({
            'seconds': timestamp / 1000,
            'eventType': kind.upper(),
            'side': row['side'],
            **{k: text(row.get(k)) for k in ('teamSlug', 'playerName', 'victimName', 'objectiveType', 'killType')},
        })
    # Simultaneous kills and objectives are distinct events.
    return sorted(events, key=lambda event: event['seconds'])


def postgame_data(body: dict, game_id: str) -> dict:
    data = validated_data(body, game_id)
    events = match_events(data)
    try:
        items = graph_points(data)
    except CitoError as error:
        if not events:
            raise
        return {'items': [], 'events': events, 'goldWarning': str(error)}
    return {'items': items, 'events': events}
