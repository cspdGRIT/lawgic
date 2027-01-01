import { useMemo, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import sectionMap from '../data/sectionMap.json'

interface Section {
  law: string
  old: string
  new: string[]
  title: string
  note?: string
}

const SECTIONS = sectionMap as Section[]
const ACTS = [
  { law: 'IPC', old: 'IPC', now: 'BNS', full: 'Indian Penal Code → Bharatiya Nyaya Sanhita, 2023' },
  { law: 'CrPC', old: 'CrPC', now: 'BNSS', full: 'Code of Criminal Procedure → Bharatiya Nagarik Suraksha Sanhita, 2023' },
  { law: 'IEA', old: 'Evidence Act', now: 'BSA', full: 'Indian Evidence Act → Bharatiya Sakshya Adhiniyam, 2023' },
]
const COMMON = ['IPC 302', 'IPC 420', 'IPC 498A', 'IPC 376', 'IPC 506', 'IPC 406', 'CrPC 154', 'CrPC 41A', 'CrPC 125', 'CrPC 438', 'CrPC 482', 'IEA 65B']
const SHOWN = 40

const squash = (s: string) => s.replace(/\s/g, '').toUpperCase()
const mainNumber = (s: string) => squash(s).split('(')[0]

// Finds a section by its old number, its new number or its subject. Naming an Act narrows
// the search: "302 IPC" looks at old numbers only, "103 BNS" at new ones.
export function findSections(query: string, act: string): Section[] {
  const number = query.match(/\d{1,3}\s?[A-Za-z]{0,2}\b(?:\s?\(\w{1,2}\))*/)?.[0]
  const rest = (number ? query.replace(number, ' ') : query).toLowerCase()
  const named = (words: RegExp) => words.test(rest)
  const oldLaw = named(/\bipc\b|penal code/) ? 'IPC' : named(/\bcrpc\b|criminal procedure/) ? 'CrPC' : named(/\biea\b|evidence act/) ? 'IEA' : ''
  const newLaw = named(/\bbns\b|nyaya/) ? 'IPC' : named(/\bbnss\b|nagarik/) ? 'CrPC' : named(/\bbsa\b|sakshya/) ? 'IEA' : ''
  const law = act || oldLaw || newLaw
  const words = rest
    .replace(/\b(ipc|crpc|iea|bnss?|bsa|sections?|sec|of|the|under|act|indian|penal|code|criminal procedure|evidence act|bharatiya|nyaya|nagarik|suraksha|sakshya|sanhita|adhiniyam)\b/g, ' ')
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2)
  if (!number && words.length === 0) return []

  const wanted = number ? squash(number) : ''
  const score = (s: Section) => {
    if (!wanted) return s.title.toLowerCase().startsWith(words[0]) ? 2 : 1
    const oldHit = newLaw ? 0 : squash(s.old) === wanted ? 4 : mainNumber(s.old) === wanted ? 2 : 0
    const newHit = oldLaw ? 0 : s.new.some((n) => squash(n) === wanted) ? 3 : s.new.some((n) => mainNumber(n) === wanted) ? 1 : 0
    return Math.max(oldHit, newHit)
  }
  return SECTIONS
    .filter((s) => (!law || s.law === law) && words.every((w) => s.title.toLowerCase().includes(w)))
    .map((s) => ({ s, rank: score(s) }))
    .filter((r) => r.rank > 0)
    .sort((a, b) => b.rank - a.rank)
    .map((r) => r.s)
}

function Row({ section }: { section: Section }) {
  const act = ACTS.find((a) => a.law === section.law)!
  return (
    <li className="py-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-gray-400">{act.old} {section.old}</span>
        <ArrowRight className="h-4 w-4 text-gold" role="img" aria-label="is now" />
        <span className="font-semibold text-white">
          {section.new.length ? `${act.now} ${section.new.join(' and ')}` : 'No matching section'}
        </span>
      </p>
      <p className="text-sm text-gray-300 mt-1">{section.title}</p>
      {section.note && <p className="text-sm text-gray-400 mt-1">{section.note}</p>}
    </li>
  )
}

export default function SectionFinder() {
  const [query, setQuery] = useState('')
  const [act, setAct] = useState('')
  const results = useMemo(() => findSections(query, act), [query, act])
  const searching = query.trim().length > 0
  const common = useMemo(
    () => COMMON.map((c) => SECTIONS.find((s) => `${s.law} ${s.old}` === c)).filter((s): s is Section => !!s && (!act || s.law === act)),
    [act],
  )
  const list = searching ? results.slice(0, SHOWN) : common

  return (
    <main className="min-h-screen bg-black">
      <div className="max-w-3xl mx-auto px-4 py-10">
        <Link to="/" className="text-gray-400 hover:text-white transition-colors text-sm">← Lawgic home</Link>
        <h1 className="font-serif text-3xl font-bold text-white mt-6">Old and new section numbers</h1>
        <p className="text-gray-300 mt-3 leading-relaxed">
          India replaced its three main criminal laws on 1 July 2024. Find the new number for an old IPC, CrPC or
          Evidence Act section, or look up a new one.
        </p>

        <div className="frame p-5 mt-8">
          <label htmlFor="section-query" className="block text-sm text-gray-300 mb-2">Section number or subject</label>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" aria-hidden="true" />
            <input
              id="section-query"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try 420 IPC, BNS 85 or bail"
              className="field pl-10 pr-4 py-3"
            />
          </div>
          <div className="flex flex-wrap gap-2 mt-4" role="group" aria-label="Choose an Act">
            {[{ law: '', label: 'All' }, ...ACTS.map((a) => ({ law: a.law, label: `${a.old} → ${a.now}` }))].map((a) => (
              <button
                key={a.law}
                onClick={() => setAct(a.law)}
                aria-pressed={act === a.law}
                className={`text-xs px-3 py-1.5 rounded-sm transition-colors ${act === a.law ? 'bg-white text-black' : 'bg-zinc-800 text-gray-300 hover:text-white'}`}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <section className="mt-8" aria-labelledby="section-results">
          <h2 id="section-results" aria-live="polite" className="font-sans text-sm font-semibold text-gold">
            {!searching ? 'Often looked up' : results.length > SHOWN ? `Showing ${SHOWN} of ${results.length} matches` : `${results.length} ${results.length === 1 ? 'match' : 'matches'}`}
          </h2>
          {list.length > 0 ? (
            <ul className="divide-y divide-zinc-800 border-b border-zinc-800">
              {list.map((s) => <Row key={`${s.law}-${s.old}`} section={s} />)}
            </ul>
          ) : (
            <p className="text-gray-300 text-sm py-4">
              Nothing found. Check the number, or search by subject, such as theft or maintenance.
            </p>
          )}
        </section>

        <section className="frame p-6 mt-10">
          <h2 className="font-sans font-semibold text-white mb-3">Which one applies to you?</h2>
          <ul className="space-y-3 text-sm text-gray-300 leading-relaxed">
            <li><strong className="text-white">The incident was before 1 July 2024:</strong> the offence still comes under the IPC.</li>
            <li><strong className="text-white">The incident was on or after 1 July 2024:</strong> the offence comes under the BNS.</li>
            <li><strong className="text-white">Cases and applications already pending on that date:</strong> these generally continue under the CrPC. New ones, including bail, are generally made under the BNSS, even if the FIR is older. High Courts have differed on this, so check with an advocate.</li>
          </ul>
        </section>

        <p className="text-xs text-gray-400 mt-6 leading-relaxed">
          Numbers are from the comparison tables by the Central Academy for Police Training, Bhopal:{' '}
          <a className="underline hover:text-white" target="_blank" rel="noreferrer" href="https://keralaprisons.gov.in/userfiles/act-and-rules/comparison_summary_BNSS_to_CrPC.pdf">CrPC and BNSS</a>,{' '}
          <a className="underline hover:text-white" target="_blank" rel="noreferrer" href="https://keralaprisons.gov.in/userfiles/act-and-rules/comparison_summary_BSA_to_IEA.pdf">Evidence Act and BSA</a>. The IPC and BNS table is
          from the same series. A matching number doesn't mean the wording or punishment is the same. This is general
          information, not legal advice.
        </p>
      </div>
    </main>
  )
}
