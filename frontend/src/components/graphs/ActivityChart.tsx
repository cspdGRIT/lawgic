import { useMemo, useState } from 'react'
import { scaleBand, scaleLinear } from 'd3-scale'
import { max } from 'd3-array'
import { useWidth } from './useWidth'

const WEEKS = 12
const DAY = 86400000
const SERIES = [
  { key: 'documents', label: 'Documents', color: '#b8963a' },
  { key: 'cases', label: 'Cases', color: '#3987e5' },
] as const

const HEIGHT = 190
const M = { top: 12, right: 20, bottom: 26, left: 28 }
const day = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function byWeek(dates: { cases: string[]; documents: string[] }) {
  const monday = new Date()
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const start = new Date(monday)
    start.setDate(start.getDate() - 7 * (WEEKS - 1 - i))
    return { start, cases: 0, documents: 0 }
  })
  for (const { key } of SERIES) {
    for (const date of dates[key]) {
      const i = Math.floor((new Date(date).getTime() - weeks[0].start.getTime()) / (7 * DAY))
      if (i >= 0) weeks[Math.min(i, WEEKS - 1)][key]++
    }
  }
  return weeks
}

/** A bar with only its top corners rounded. */
const bar = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`

/** Cases and documents created in each of the last 12 weeks. Shows nothing until there is some. */
export default function ActivityChart({ cases, documents }: { cases: string[]; documents: string[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [over, setOver] = useState<number | null>(null)
  const weeks = useMemo(() => byWeek({ cases, documents }), [cases, documents])
  const top = max(weeks, (w) => w.cases + w.documents) ?? 0
  if (!top) return null

  const x = scaleBand<number>().domain(weeks.map((_, i) => i)).range([M.left, Math.max(width - M.right, M.left + 1)]).padding(0.35)
  const y = scaleLinear().domain([0, top]).nice(4).range([HEIGHT - M.bottom, M.top])
  const bw = Math.min(x.bandwidth(), 26)
  const shown = over === null ? null : weeks[over]
  const labelEvery = width < 520 ? 4 : 2

  return (
    <section className="frame p-5 sm:p-6" aria-labelledby="activity-title">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-4">
        <h2 id="activity-title" className="font-sans font-semibold text-white">Your last 12 weeks</h2>
        <ul className="flex gap-4 text-sm text-gray-300">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} /> {s.label}
            </li>
          ))}
        </ul>
      </div>
      <div ref={ref} className="relative" style={{ height: HEIGHT }} onMouseLeave={() => setOver(null)}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            {y.ticks(Math.min(4, top)).filter(Number.isInteger).map((v) => (
              <g key={v}>
                <line x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} stroke="#27272a" />
                <text x={M.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize="12" fill="#a1a1aa">{v}</text>
              </g>
            ))}
            {weeks.map((w, i) => {
              const left = x(i)! + (x.bandwidth() - bw) / 2
              const split = y(w.documents)
              const gap = w.documents && w.cases ? 2 : 0
              return (
                <g key={i} opacity={over === null || over === i ? 1 : 0.45}>
                  {w.documents > 0 && <path d={bar(left, split, bw, y(0) - split, w.cases ? 0 : 4)} fill={SERIES[0].color} />}
                  {w.cases > 0 && <path d={bar(left, y(w.documents + w.cases), bw, split - y(w.documents + w.cases) - gap, 4)} fill={SERIES[1].color} />}
                  {(WEEKS - 1 - i) % labelEvery === 0 && (
                    <text x={left + bw / 2} y={HEIGHT - 6} textAnchor="middle" fontSize="12" fill="#a1a1aa">{day(w.start)}</text>
                  )}
                  <rect x={x(i)! - (x.step() - x.bandwidth()) / 2} y={0} width={x.step()} height={HEIGHT} fill="transparent" onMouseEnter={() => setOver(i)} onClick={() => setOver(i)} />
                </g>
              )
            })}
          </svg>
        )}
        {shown && (
          <div
            className="absolute top-0 pointer-events-none bg-zinc-800 border border-zinc-600 rounded px-3 py-2 text-xs text-gray-200 whitespace-nowrap"
            // Beside the bar, on whichever side has room, so it never covers it
            style={over! < WEEKS / 2 ? { left: x(over!)! + x.step() } : { right: width - x(over!)! + x.step() - x.bandwidth() }}
          >
            <p className="text-white font-semibold mb-0.5">Week of {day(shown.start)}</p>
            <p>Documents: {shown.documents}</p>
            <p>Cases: {shown.cases}</p>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Cases and documents created each week</caption>
        <thead><tr><th>Week of</th><th>Documents</th><th>Cases</th></tr></thead>
        <tbody>{weeks.map((w, i) => <tr key={i}><th>{day(w.start)}</th><td>{w.documents}</td><td>{w.cases}</td></tr>)}</tbody>
      </table>
    </section>
  )
}
