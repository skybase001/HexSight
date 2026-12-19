import { ChartNoAxesCombined, CircleHelp } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Snapshot } from '../api/types'
import './goldTimeline.css'

type Point = { seconds: number; blue: number; red: number; diff: number }
type Props = { gameId: string; history: Snapshot[]; finished: boolean; replay: boolean; pendingId: string; onReplay: (id: string) => void }

const clock = (s: number) => [Math.floor(s / 60), Math.floor(s % 60)].map(n => String(n).padStart(2, '0')).join(':')
const gold = (n: number) => n.toLocaleString('en-US')
const lead = (n: number) => n === 0 ? '经济持平' : (n > 0 ? '蓝方领先 ' : '红方领先 ') + gold(Math.abs(n))

function snapshotPoints(history: Snapshot[], gameId: string) {
  const map = new Map<number, Point>()
  for (const s of history) {
    const { game_time: seconds, blue: { gold: blue }, red: { gold: red } } = s
    if (s.game_id !== gameId || seconds == null || blue == null || red == null) continue
    map.set(seconds, { seconds, blue, red, diff: blue - red })
  }
  return [...map.values()].sort((a, b) => a.seconds - b.seconds)
}

export function GoldTimeline({ gameId, history, finished, replay, pendingId, onReplay }: Props) {
  const [archive, setArchive] = useState<Point[]>([])
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const requested = finished || replay || retry > 0
  const [loading, setLoading] = useState(false)
  const live = useMemo(() => snapshotPoints(history, gameId), [history, gameId])
  useEffect(() => {
    if (!gameId || !requested) return
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setMessage('')
    api<{items: Point[]}>(`/api/games/${gameId}/postgame`, { signal })
      .then(({ items }) => {
        if (signal.aborted) return
        if (items.length) setArchive(items)
        else setMessage('暂无赛后经济数据')
      })
      .catch(e => { if (!signal.aborted) setMessage(e.message || '赛后数据读取失败') })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [gameId, requested, retry])

  const points = archive.length ? archive : live
  return <section className="panel gold-timeline" aria-label="双方经济差曲线">
    <div className="gt-title">
      <h2><ChartNoAxesCombined size={18} />双方经济差曲线 <small>// GOLD DIFF</small></h2>
      <span>{archive.length ? '赛后回放' : live.length ? '监控快照' : '等待数据'}</span>
    </div>
    <GoldPlot key={archive.length ? 'archive' : 'history'} points={points} />
    {pendingId ? <div className="gt-source">
      <span>使用上方 Game ID 回看已结束的小局</span>
      <button disabled={!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(pendingId)}
        onClick={() => onReplay(pendingId)}>读取赛后曲线</button>
    </div> : gameId && !archive.length && <div className="gt-source">
      <span role="status">{message || (live.length ? '最近 30 分钟快照' : '等待有效经济快照')}</span>
      <button disabled={loading} onClick={() => setRetry(n => n + 1)}>
        {loading ? '读取中…' : message ? '重试赛后数据' : '读取赛后曲线'}
      </button>
    </div>}
  </section>
}

function GoldPlot({ points }: { points: Point[] }) {
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(480)
  const [cursor, setCursor] = useState<number | null>(null)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)))
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])
  const last = points.at(-1)
  const start = points[0]?.seconds ?? 0
  const end = last ? Math.max(last.seconds, start + 1) : 1800
  const limit = last ? Math.max(1000, Math.ceil(Math.max(...points.map(p => Math.abs(p.diff))) / 1000) * 1000) : 6000
  const x = (t: number) => 44 + (width - 66) * (t - start) / (end - start)
  const y = (v: number) => 96 - 76 * v / limit
  const minInterval = (end - start) / Math.max(2, Math.floor((width - 66) / 68))
  const interval = [1, 5, 10, 15, 30, 60, 120, 180, 300, 600, 900, 1200, 1800].find(n => n >= minInterval)
    ?? Math.ceil(minInterval / 3600) * 3600
  const ticks = [start]
  for (let t = Math.ceil(start / interval) * interval; t < end; t += interval) {
    if (x(t) - x(start) >= 48 && x(end) - x(t) >= 48) ticks.push(t)
  }
  ticks.push(end)
  const index = cursor == null ? points.length - 1 : Math.min(cursor, points.length - 1)
  const current = points[index]
  const line = points.map((p, i) => i ? `H${x(p.seconds)}V${y(p.diff)}` : `M${x(p.seconds)},${y(p.diff)}`).join('')
  return <div className="gt-graph">
    <div className="gt-values">
      <span className="gt-blue">▲ 蓝方 {current ? gold(current.blue) : '—'}</span>
      <strong>{current ? lead(current.diff) : '蓝方 − 红方'}</strong>
      <span className="gt-red">红方 {current ? gold(current.red) : '—'} ▼</span>
    </div>
    <div ref={plot} className="gt-plot">
      <svg width="100%" height="204" viewBox={`0 0 ${width} 204`} aria-label="蓝方经济减红方经济，正值蓝方领先，负值红方领先"
        role="img" onPointerLeave={() => setCursor(null)}
        onPointerMove={event => {
          if (!last) return
          const t = start + (event.clientX - event.currentTarget.getBoundingClientRect().left - 44) / (width - 66) * (end - start)
          setCursor(points.reduce((best, p, i) => Math.abs(p.seconds - t) < Math.abs(points[best].seconds - t) ? i : best, 0))
        }}>
        <defs>
          <linearGradient id="gold-side" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="192">
            <stop offset="50%" stopColor="#369aff"/><stop offset="50%" stopColor="#ff5555"/>
          </linearGradient>
        </defs>
        <rect x="44" y="20" width={width - 66} height="76" fill="#1169f5" opacity=".06"/>
        <rect x="44" y="96" width={width - 66} height="76" fill="#ff4545" opacity=".05"/>
        {ticks.map(t => <g key={t}>
            <path d={`M${x(t)} 20V172`} stroke="#322c37" strokeDasharray="2 4"/>
            <text x={x(t)} y="193" textAnchor="middle" fill="#c1b6c8">{clock(t)}</text>
          </g>)}
        {[1, .5, 0, -.5, -1].map(f => <g key={f}>
          <path d={`M44 ${y(f * limit)}H${width - 22}`} stroke={f ? '#4a414f' : '#ecc300'} strokeDasharray={f ? '3 4' : '6 4'}/>
          <text x="37" y={y(f * limit) + 4} textAnchor="end" fill={f > 0 ? '#79bcff' : f < 0 ? '#ff8585' : '#ecc300'}>
            {f ? (f > 0 ? '+' : '') + (limit * f / 1000) + 'k' : '0'}
          </text>
        </g>)}
        {last && <>
          <path d={line + `V96H44Z`} fill="url(#gold-side)" opacity=".18"/>
          <path d={line} fill="none" stroke="url(#gold-side)" strokeWidth="2.6"/>
          <path d={`M${x(current.seconds)} 16V174`} stroke="#ffe05a" strokeDasharray="3 4"/>
          <rect x={x(current.seconds)-4} y={y(current.diff)-4} width="8" height="8" fill="#ffdb33" stroke="#111"/>
        </>}
      </svg>
      {!last && <div className="gt-empty"><CircleHelp size={22}/>等待经济数据接入</div>}
    </div>
    {current && <div className="gt-scrub">
      <b>{clock(current.seconds)}</b>
      <input type="range" min={0} max={points.length - 1} value={index} aria-label="查看经济曲线时间点"
        aria-valuetext={clock(current.seconds) + ' ' + lead(current.diff)}
        onChange={e => setCursor(Number(e.target.value))} />
      <button onClick={() => setCursor(null)}>最新</button>
    </div>}
  </div>
}
