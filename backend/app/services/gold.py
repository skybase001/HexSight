"""Reduce completed-game data to game seconds and blue minus red gold."""

from backend.app.clients.cito import CitoError
from backend.app.services.normalizer import number


def validated_data(body: dict, game_id: str) -> dict:
    data = body.get('data', body)
    if not isinstance(data, dict):
        raise CitoError('schema', '赛后数据结构异常')
    returned_id = data.get('gameId') or body.get('gameId')
    if returned_id and str(returned_id).removeprefix('lol-game-') != game_id.removeprefix('lol-game-'):
        raise CitoError('schema', '赛后数据的小局 ID 不匹配')
    return data


def gold_points(body: dict, game_id: str) -> list[dict]:
    return graph_points(validated_data(body, game_id))


def graph_points(data: dict) -> list[dict]:
    quality = data.get('dataQuality') or {}
    if isinstance(quality, dict) and (quality.get('goldGraphAvailable') is False
                                      or quality.get('allZeroGoldGraphSuppressed')):
        return []
    graph = data.get('goldGraph')
    if graph is None:
        return []
    if not isinstance(graph, list):
        raise CitoError('schema', '无法识别赛后经济曲线')
    points = {}
    for row in graph:
        if not isinstance(row, dict):
            continue
        timestamp = number(row.get('timestamp'))
        blue = number(row.get('blueGold'))
        red = number(row.get('redGold'))
        if timestamp is None or blue is None or red is None:
            continue
        # The final minute can have a corrected total at the same timestamp.
        points[timestamp] = {'seconds': timestamp / 1000, 'diff': blue - red, 'blue': blue, 'red': red}
    if graph and not points:
        raise CitoError('schema', '赛后曲线缺少双方经济或比赛时间')
    return [points[t] for t in sorted(points)]
