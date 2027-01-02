import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useWidth } from '../components/graphs/useWidth'
import { accessAPI, errorMessage } from '../lib/api'
import type { Growth, GrowthDay } from '../types'

const PERIODS = ['7', '30', '90'] as const
type Period = (typeof PERIODS)[number]

const TILES: { key: 'visits' | 'signups' | 'first_drafts' | 'came_back' | 'paid'; label: string; help: string }[] = [
  { key: 'visits', label: 'Visits', help: 'Browser tabs that opened the site' },
  { key: 'signups', label: 'Sign-ups', help: 'New accounts, without explorers' },
  { key: 'first_drafts', label: 'First draft', help: 'People who made their first document' },
  { key: 'came_back', label: 'Came back', help: 'Used it on two or more days' },
  { key: 'paid', label: 'Paid', help: 'People with a confirmed payment' },
]

const PAGES: [string, string][] = [
  ['home', 'Home page'],
  ['cheque-bounce', 'Cheque bounce kit'],
  ['cheque-dates', 'Entered a date in the cheque calculator'],
  ['sections', 'Old and new sections'],
  ['rights', 'Know your rights'],
  ['law-students', 'Law students'],
  ['register', 'Create account page'],
]

const n = (value: number) => value.toLocaleString('en-IN')
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function DayBars({ title, days, value }: { title: string; days: GrowthDay[]; value: 'visits' | 'signups' }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [over, setOver] = useState<number | null>(null)
  const height = 120
  const max = Math.max(...days.map((d) => d[value]), 1)
  const step = width / days.length
  const bar = Math.max(Math.min(step - 2, 24), 1)
  const shown = over === null ? null : days[over]

  return (
    <figure className="frame p-5">
      <figcaption className="flex items-baseline justify-between gap-3 mb-4 text-sm">
        <span className="font-semibold text-white">{title}</span>
        <span className="text-gray-300">{shown ? `${shortDay(shown.day)}: ${n(shown[value])}` : `Highest day: ${n(Math.max(...days.map((d) => d[value])))}`}</span>
      </figcaption>
      <div ref={ref} onPointerLeave={() => setOver(null)}>
        <svg width={width} height={height} role="img" aria-label={`${title}. The table below has every number.`} className="block">
          <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke="#3f3f46" />
          {days.map((d, i) => {
            const h = (d[value] / max) * (height - 8)
            const r = Math.min(4, bar / 2, h)
            const x = i * step + (step - bar) / 2
            return (
              <g key={d.day} onPointerEnter={() => setOver(i)} onPointerDown={() => setOver(i)}>
                <rect x={i * step} width={step} height={height} fill="transparent" />
                {h > 0 && (
                  <path
                    d={`M${x},${height}V${height - h + r}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}V${height}Z`}
                    fill={over === i ? '#e6cf85' : '#c9a84c'}
                  />
                )}
              </g>
            )
          })}
        </svg>
      </div>
      <div className="flex justify-between text-xs text-gray-400 mt-2">
        <span>{shortDay(days[0].day)}</span>
        <span>{shortDay(days[days.length - 1].day)}</span>
      </div>
    </figure>
  )
}

function Numbers({ data, period }: { data: Growth; period: Period }) {
  // Visits weren't counted for the whole earlier period until counting is two periods old.
  const firstDayBefore = new Date(`${data.days[0].day}T00:00:00Z`)
  firstDayBefore.setUTCDate(firstDayBefore.getUTCDate() - Number(period))
  const comparable = !!data.counting_since && data.counting_since <= firstDayBefore.toISOString().slice(0, 10)

  return (
    <>
      <dl className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        {TILES.map((t) => (
          <div key={t.key} className="frame frame-sm p-4 flex flex-col">
            <dt className="text-sm text-gray-300">{t.label}</dt>
            <dd className="font-serif text-3xl font-bold text-white mt-1">{n(data[t.key])}</dd>
            <dd className="text-xs text-gray-400 mt-1">
              {t.key === 'visits' && !comparable ? 'No earlier count yet' : `${n(data.before[t.key])} in the ${period} days before`}
            </dd>
            <dd className="text-xs text-gray-400 mt-2">{t.help}</dd>
          </div>
        ))}
      </dl>

      <p className="text-sm text-gray-300 mb-6">
        Received ₹{n(data.rupees)} in confirmed payments. {n(data.explorers)} {data.explorers === 1 ? 'person' : 'people'} looked
        around as an explorer.
      </p>

      <div className="grid lg:grid-cols-2 gap-4 mb-4">
        <DayBars title="Visits a day" days={data.days} value="visits" />
        <DayBars title="Sign-ups a day" days={data.days} value="signups" />
      </div>
      <details className="mb-8 text-sm text-gray-300">
        <summary className="cursor-pointer hover:text-white">Show the daily numbers</summary>
        <div tabIndex={0} role="region" aria-label="Daily numbers" className="max-h-72 overflow-y-auto mt-3">
          <table className="w-full max-w-sm text-left">
            <thead className="text-gray-400"><tr><th className="py-1 font-normal">Day</th><th className="font-normal">Visits</th><th className="font-normal">Sign-ups</th></tr></thead>
            <tbody>
              {[...data.days].reverse().map((d) => (
                <tr key={d.day} className="border-t border-zinc-800"><td className="py-1.5">{shortDay(d.day)}</td><td>{n(d.visits)}</td><td>{n(d.signups)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <h2 className="font-sans font-semibold text-white mb-2">Public pages</h2>
      <table className="w-full text-sm text-left border-y border-zinc-800">
        <thead className="sr-only"><tr><th>Page</th><th>Visits</th></tr></thead>
        <tbody className="divide-y divide-zinc-800">
          {PAGES.map(([key, label]) => (
            <tr key={key}><td className="py-2.5 pr-4 text-gray-300">{label}</td><td className="text-right text-white font-semibold">{n(data.pages[key] ?? 0)}</td></tr>
          ))}
        </tbody>
      </table>

      <p className="text-xs text-gray-400 mt-6 leading-relaxed">
        {data.counting_since ? `Visits have been counted since ${shortDay(data.counting_since)}. ` : 'No visits counted yet. '}
        They are daily totals with nothing about the visitor, so one person using two tabs or devices counts twice, and some
        automated visits may be included. Browsers where an admin has signed in, admin accounts and test accounts with a plain username
        aren’t counted. Days are in India time.
      </p>
    </>
  )
}

export default function AdminGrowth() {
  const [period, setPeriod] = useState<Period>('30')
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-growth', period],
    queryFn: () => accessAPI.adminGrowth(period),
    staleTime: 60_000,
  })

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif text-2xl font-bold text-white">Growth</h1>
          <p className="text-gray-400 text-sm mt-0.5">Who finds Lawgic, tries it, comes back and pays</p>
        </div>
        <div className="flex bg-zinc-800 rounded-sm p-1 text-sm" role="group" aria-label="Choose a period">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              aria-pressed={period === p}
              className={`px-3 py-2 rounded-sm transition-colors ${period === p ? 'bg-white text-black font-semibold' : 'text-gray-300 hover:text-white'}`}
            >
              {p} days
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert" className="bg-red-950 border border-red-800 text-red-300 px-4 py-3 text-sm rounded-sm">
          {errorMessage(error, 'Could not load the numbers. Please refresh and try again.')}
        </p>
      ) : isLoading || !data ? (
        <p className="text-gray-400 text-sm">Loading...</p>
      ) : (
        <Numbers data={data} period={period} />
      )}
    </div>
  )
}
