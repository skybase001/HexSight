import { useEffect, useRef, useState } from 'react'
import { Zap } from 'lucide-react'
import type { MatchEvent, usePostgame } from '../hooks/usePostgame'
import './eventTimeline.css'

const filters = ['关键', '击杀', '资源', '建筑', '全部'] as const
const resources: Record<string, string> = {
  DRAGON: '小龙', BARON: '纳什男爵', HERALD: '峡谷先锋', VOIDGRUB: '虚空巢虫', ATAKHAN: '厄塔汗',
}
const buildings: Record<string, string> = { PLATE: '镀层', TOWER: '防御塔', INHIBITOR: '水晶' }
const objectives: Record<string, string> = {
  CLOUD: '云端亚龙', OCEAN: '海洋亚龙', MOUNTAIN: '山脉亚龙', INFERNAL: '炼狱亚龙',
  CHEMTECH: '炼金亚龙', HEXTECH: '海克斯亚龙', ELDER: '远古巨龙',
  TOP: '上路', MID: '中路', BOT: '下路', T1: '一塔', T2: '二塔', T3: '高地塔', NEXUS: '门牙塔',
}
const clock = (s: number) => [Math.floor(s / 60), Math.floor(s % 60)].map(n => String(n).padStart(2, '0')).join(':')

function describe(e: MatchEvent) {
  const objective = e.objectiveType?.toUpperCase() || ''
  const player = e.playerName || ''
  if (e.eventType === 'CHAMPION_KILL') {
    const kill = e.killType?.toUpperCase() === 'FIRST_BLOOD' ? '一血' : '击杀'
    return [player, kill, e.victimName].filter(Boolean).join(' ')
  }
  if (buildings[e.eventType]) {
    const parts = objective.split(' ')
    const lane = parts.find(p => ['TOP', 'MID', 'BOT'].includes(p))
    const tower = parts.includes('NEXUS') ? '门牙塔' : objectives[parts[0]]
    const target = e.eventType === 'TOWER' ? tower || '防御塔' : buildings[e.eventType]
    return [player, (lane ? objectives[lane] : '') + target].filter(Boolean).join(' · ')
  }
  return [player, objectives[objective] || resources[e.eventType] || e.eventType].filter(Boolean).join(' · ')
}

type Group = { events: MatchEvent[]; left: number; pin: number; side: MatchEvent['side'] }
const cardWidth = 162
const margin = 30

function layout(events: MatchEvent[], width: number, duration: number) {
  const groups: Group[] = []
  for (const side of ['blue', 'red'] as const) {
    let last: Group | undefined
    for (const event of events) {
      if (event.side !== side) continue
      const pin = margin + event.seconds / duration * (width - 2 * margin)
      const left = Math.max(6, Math.min(pin - cardWidth / 2, width - cardWidth - 6))
      if (last && left < last.left + cardWidth + 10) last.events.push(event)
      else {
        last = { events: [event], left, pin, side }
        groups.push(last)
      }
    }
  }
  return groups.sort((a, b) => a.pin - b.pin)
}

export function EventTimeline({ postgame }: { postgame: ReturnType<typeof usePostgame> }) {
  const { events, items, loading, error, gameId } = postgame
  const [filter, setFilter] = useState<typeof filters[number]>('关键')
  const [selected, setSelected] = useState<MatchEvent | null>(null)
  const visible = events.filter(e => {
    switch (filter) {
      case '击杀': return e.eventType === 'CHAMPION_KILL'
      case '资源': return !!resources[e.eventType]
      case '建筑': return !!buildings[e.eventType]
      case '关键': return e.eventType !== 'PLATE'
      default: return true
    }
  })
  const duration = Math.max(events.at(-1)?.seconds || 0, items.at(-1)?.seconds || 0, 1)
  const blue = visible.filter(e => e.side === 'blue').length
  const name = (side: MatchEvent['side']) => events.find(e => e.side === side && e.teamSlug)?.teamSlug?.toUpperCase()
    || (side === 'blue' ? '蓝方' : '红方')
  const [width, setWidth] = useState(0)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width - 2))
    observer.observe(panel.current!)
    return () => observer.disconnect()
  }, [])
  const track = Math.max(width, 850, Math.min(3000, duration * .85))
  const scroll = useRef<HTMLDivElement>(null)
  const firstTime = visible[0]?.seconds
  useEffect(() => {
    if (scroll.current && firstTime != null) {
      scroll.current.scrollLeft = Math.max(0, margin + firstTime / duration * (track - 2 * margin) - width * .45)
    }
  }, [firstTime, duration, track, width, filter])
  const groups = layout(visible, track, duration)
  const expanded = groups.find(g => selected && g.events.includes(selected))
  const step = duration <= 600 ? 60 : 300
  const times = [0]
  for (let t = step; t < duration; t += step) {
    if ((duration - t) / duration * (track - 2 * margin) > 65) times.push(t)
  }
  times.push(duration)
  return <section ref={panel} className="panel event-timeline" aria-label="对局关键事件时间线">
    <div className="et-heading">
      <h2><Zap size={18} fill="currentColor"/>对局关键事件时间线 <small>// MATCH EVENT TIMELINE</small></h2>
      {events.length > 0 && <div className="et-counts">
        <b className="et-blue">{name('blue')} {blue}</b>
        <b className="et-red">{name('red')} {visible.length - blue}</b>
        <b>共 {visible.length} 个事件</b>
      </div>}
    </div>
    {!events.length ? <div className="et-wait">
      {loading ? '正在读取赛后事件…' : error || (gameId ? '本局暂无赛后事件' : '比赛结束后自动加载，或输入 Game ID 读取赛后数据')}
      {gameId && items.length > 0 && !loading && <button onClick={postgame.retry}>刷新事件</button>}
    </div> : <>
      <div className="et-controls">
        {filters.map(f => <button key={f} aria-pressed={f === filter} onClick={() => {
          setFilter(f)
          setSelected(null)
        }}>{f}</button>)}
        <span>点击节点查看明细</span>
      </div>
      {visible.length ? <div className="et-scroll" ref={scroll}>
        <div className="et-track" style={{ width: track }}>
          <div className="et-axis" />
          {visible.map((e, i) => <i key={i} className={`et-tick et-${e.side}`} aria-hidden
            style={{ left: margin + e.seconds / duration * (track - margin * 2) }} />)}
          {times.map(t => <time key={t} style={{ left: margin + t / duration * (track - margin * 2) }}>{clock(t)}</time>)}
          {groups.map(g => {
            const first = g.events[0]
            return <button key={g.side + first.seconds} className={`et-node et-${g.side}`}
              style={{ left: g.left, width: cardWidth }} aria-expanded={expanded === g}
              onClick={() => setSelected(expanded === g ? null : first)}>
              <b>{clock(first.seconds)}{g.events.length > 1 && <em>+{g.events.length - 1}</em>}</b>
              <span>{describe(first)}</span>
              <i style={{ left: g.pin - g.left }}/>
            </button>
          })}
        </div>
      </div> : <div className="et-wait">本局没有此类事件</div>}
      {expanded && <div className={`et-detail et-${expanded.side}`}>
        {expanded.events.map((e, i) => <div key={i}>
          <b>{clock(e.seconds)} · {name(e.side)}</b> {describe(e)}
        </div>)}
      </div>}
    </>}
  </section>
}
