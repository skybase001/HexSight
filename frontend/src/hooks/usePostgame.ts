import { useEffect, useState } from 'react'
import { api } from '../api/client'

export type GoldPoint = { seconds: number; blue: number; red: number; diff: number }
export type MatchEvent = {
  seconds: number; side: 'blue' | 'red'; eventType: string
  teamSlug: string | null; playerName: string | null; victimName: string | null
  objectiveType: string | null; killType: string | null
}

type Result = { items: GoldPoint[]; events?: MatchEvent[]; goldWarning?: string }
const empty = { gameId: '', items: [] as GoldPoint[], events: [] as MatchEvent[], loading: false, error: '', message: '' }

export function usePostgame(gameId: string, automatic: boolean) {
  const [state, setState] = useState(empty)
  const [manual, setManual] = useState({ id: '', attempt: 0 })
  const attempt = manual.id === gameId ? manual.attempt : 0
  const requested = automatic || attempt > 0
  useEffect(() => {
    if (!gameId || !requested) {
      setState(empty)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    setState(old => ({ ...(old.gameId === gameId ? old : empty), gameId, loading: true, error: '', message: '' }))
    api<Result>(`/api/games/${gameId}/postgame`, { signal })
      .then(({ items, events = [], goldWarning }) => {
        if (!signal.aborted) setState({ gameId, items, events, loading: false, error: '',
          message: items.length ? '' : goldWarning || '暂无赛后经济数据' })
      })
      .catch(e => {
        if (!signal.aborted) setState(old => ({ ...old, loading: false, error: e.message || '赛后数据读取失败' }))
      })
    return () => controller.abort()
  }, [gameId, requested, attempt])
  return { ...(state.gameId === gameId ? state : empty), retry: () => setManual({ id: gameId, attempt: attempt + 1 }) }
}
