import { useEffect, useState } from 'react'
import { api } from '../api/client'
import './liveMatches.css'

type Live = {
  matchId: string | null; gameId: string | null
  league: string | null; stage: string | null; format: string | null
  team1: string | null; team2: string | null
  score1: number | null; score2: number | null
  gold1: number | null; gold2: number | null
  game: number | null; seconds: number | null
  leader?: string; lead?: number
}
type Props = {
  busy: boolean
  monitor: (target: {matchId: string; gameId: string | null}) => void
}

function LiveCard({item: m, busy, monitor}: Props & {item: Live}) {
  const diff = m.gold1 != null && m.gold2 != null ? m.gold1 - m.gold2 : null
  const lead = diff === null ? m.lead : Math.abs(diff)
  const leader = diff === null ? m.leader : diff > 0 ? m.team1 : m.team2
  const time = m.seconds == null ? '--:--' : Math.floor(m.seconds / 60) + ':' + String(Math.floor(m.seconds % 60)).padStart(2, '0')
  return <article className="lm-card">
    <header>{m.league || 'LOL'} {m.stage}
      <div>{m.format?.toUpperCase()} {m.format && '· '}<b>{m.team1 || '待定'}</b> vs <b>{m.team2 || '待定'}</b></div>
    </header>
    <div className="lm-score">
      Game {m.game ?? '—'} · {time}
      <div><strong>{m.score1 ?? '–'} − {m.score2 ?? '–'}</strong>
        {lead != null && <aside>{lead ? leader : '经济持平'}<br/>{lead > 0 && '+' + (lead / 1000).toFixed(1) + 'k'}</aside>}
      </div>
    </div>
    <code>gameId: {m.gameId || '尚未公布'}</code>
    <button disabled={busy || (!m.gameId && !m.matchId)}
      onClick={() => monitor({matchId: m.matchId || '', gameId: m.gameId})}>
      ⚡ {m.gameId ? '立即接入监控' : '进入本场大屏'}
    </button>
  </article>
}

export function LiveMatches(props: Props) {
  const [items, setItems] = useState<Live[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      if (!document.hidden) {
        try {
          const result = await api<{items: Live[]}>('/api/schedule/live', {signal})
          if (!Array.isArray(result.items)) throw new Error()
          if (!signal.aborted) { setItems(result.items); setFailed(false) }
        } catch {
          if (!signal.aborted) { setFailed(true); setItems(null) }
        }
      }
      if (!signal.aborted) timer = setTimeout(load, 30000)
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [retry])
  const count = items?.length ?? 0
  return <section className="lm" aria-label="正在进行中的比赛">
    <div className="lm-heading">
      <h2>正在进行中的比赛 // LIVE MATCHES</h2>
      <b role="status">{items ? String(count).padStart(2, '0') + ' 场激战中' + (count ? '' : ' // STANDBY') : failed ? 'OFFLINE' : '扫描中'}</b>
    </div>
    {count > 0 ? <>
      <div className="lm-on">✚ <span>✚ 比赛进行中</span></div>
      <div className="lm-grid">{items?.map((item, i) =>
        <LiveCard key={item.gameId || item.matchId || i} item={item} {...props}/>)}</div>
    </> : <div className="lm-empty">
      <strong>{failed ? '!' : items ? '?' : '…'}</strong>
      {failed ? <><h3>直播列表暂时无法获取</h3><button onClick={() => setRetry(r => r + 1)}>重新加载</button></>
        : items ? <>
          <h3>NO LIVE MATCHES <span>// 当前暂无正在进行的比赛</span></h3>
          <p>您可以查看下方即将开赛的焦点赛程，或在监控总览大屏手动输入 gameId 接入监控。</p>
          <div><b>■　RADAR STANDBY · AUTO-POLLING 30S</b><a href="#upcoming">[ ↓ 查看即将开赛 ]</a></div>
        </> : '正在扫描实时赛事…'}
    </div>}
  </section>
}
