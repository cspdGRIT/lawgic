import { useEffect, useMemo, useState } from 'react'
import { useWidth } from './useWidth'
import './graphs.css'

// Lok Sabha Unstarred Question 3295, answered 7 August 2026 (National Judicial Data Grid).
// Update all three figures together, from one reply, along with AS_ON.
const AS_ON = '28 July 2026'
const COURTS = [
  { name: 'District and subordinate courts', cases: 49916653, short: '4.99 crore' },
  { name: 'High Courts', cases: 6467391, short: '64.67 lakh' },
  { name: 'Supreme Court', cases: 92755, short: '92,755' },
]
const LAKH = 100000
const TOTAL_CRORE = (COURTS.reduce((sum, c) => sum + c.cases, 0) / 1e7).toFixed(2)
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Packs n dots into a disc, like the seeds of a sunflower. Area stays proportional to n. */
function Dots({ n, spacing }: { n: number; spacing: number }) {
  const r = spacing * Math.sqrt(n) + spacing
  return (
    <svg width={2 * r} height={2 * r} viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`} aria-hidden="true" className="block overflow-visible">
      {Array.from({ length: n }, (_, i) => {
        const distance = spacing * Math.sqrt(i + 0.5)
        return (
          <circle
            key={i} className="cc-dot" r={spacing * 0.68} style={{ animationDelay: `${i * 2}ms` }}
            cx={distance * Math.cos(i * GOLDEN_ANGLE)} cy={distance * Math.sin(i * GOLDEN_ANGLE)}
          />
        )
      })}
    </svg>
  )
}

export default function CourtCases() {
  const [ref, width, element] = useWidth<HTMLDivElement>()
  const [seen, setSeen] = useState(false)
  const spacing = width >= 620 ? 7.4 : Math.min(5.6, width / 50)

  useEffect(() => {
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { threshold: 0.2 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])

  const figures = useMemo(() => COURTS.map((c) => ({ ...c, dots: Math.round(c.cases / LAKH) })), [])

  return (
    <div className="grid lg:grid-cols-[1fr_1.7fr] gap-10 items-center">
      <div>
        <h3 className="font-serif text-2xl sm:text-3xl font-bold mb-3">{TOTAL_CRORE} crore cases are waiting</h3>
        <p className="text-gray-400 leading-relaxed">
          Almost nine in ten are in district and subordinate courts, the ones closest to home. Going in prepared helps.
        </p>
        <p className="flex items-center gap-2 text-sm text-gray-300 mt-5">
          <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-gold" /> Each dot is 1 lakh cases
        </p>
      </div>
      <div ref={ref}>
        <ul className={`flex flex-wrap items-end justify-center sm:justify-between gap-x-8 gap-y-8 ${seen ? 'cc-seen' : ''}`}>
          {width > 0 && figures.map((c, i) => (
            <li key={c.name} className={`flex flex-col items-center text-center ${i === 0 ? 'w-full sm:w-auto' : ''}`}>
              <Dots n={c.dots} spacing={spacing} />
              <span className="text-xl font-semibold text-white mt-4">{c.short}</span>
              <span className="text-sm text-gray-400">{c.name}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="lg:col-span-2 text-xs text-gray-400">
        Cases pending on {AS_ON}. Source: Lok Sabha Unstarred Question 3295, answered 7 August 2026, using the National
        Judicial Data Grid, as{' '}
        <a href="https://clauseaudit.com/in/data/pending-court-cases-india-statistics" target="_blank" rel="noreferrer" className="underline hover:text-white">listed by ClauseAudit</a>.{' '}
        <a href="https://njdg.ecourts.gov.in/" target="_blank" rel="noreferrer" className="underline hover:text-white">See the latest count</a>
      </p>
    </div>
  )
}
