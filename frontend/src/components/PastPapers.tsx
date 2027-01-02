import { useState } from 'react'
import { BLOG_HOME, type Subject } from '../data/lawSchool'

const SHOWN = 10

/** What the subject's old exams asked, topic by topic. The papers themselves stay on the blog. */
export default function PastPapers({ past, onAsk }: { past: NonNullable<Subject['past']>; onAsk: (question: string) => void }) {
  const [all, setAll] = useState(false)
  const { papers, topics } = past
  const first = papers[0].when
  const last = papers[papers.length - 1].when

  return (
    <section className="mt-10" aria-labelledby="past">
      <h2 id="past" className="font-serif text-xl font-bold text-white mb-1">Asked in past exams</h2>
      <p className="text-sm text-gray-300 leading-relaxed">
        {papers.length === 1
          ? `From one Osmania University exam session, ${first}.`
          : `From ${papers.length} Osmania University exam sessions, ${first} to ${last}. Each bar is one session, oldest first. Gold means the topic came up.`}{' '}
        Choose a topic to ask the study helper.
      </p>

      <ul className="divide-y divide-zinc-800 border-y border-zinc-800 mt-4">
        {(all ? topics : topics.slice(0, SHOWN)).map((t) => {
          const latest = papers[t.asked[t.asked.length - 1]].when
          return (
            <li key={t.topic}>
              <button onClick={() => onAsk(`Explain: ${t.topic}`)} className="group w-full text-left py-3 sm:flex sm:items-center sm:gap-4">
                <span className="block flex-1 min-w-0">
                  <span className="block text-sm text-white group-hover:text-gold transition-colors">{t.topic}</span>
                  <span className="block text-xs text-gray-400 mt-0.5">
                    Unit {t.unit}{papers.length > 1 && ` · ${t.asked.length} of ${papers.length} sessions · last in ${latest}`}
                  </span>
                </span>
                {papers.length > 1 && (
                  <span className="flex gap-[3px] mt-2 sm:mt-0 flex-shrink-0" aria-hidden="true">
                    {papers.map((p, i) => (
                      <span key={p.when} title={p.when} className={`h-4 w-[5px] rounded-[1px] ${t.asked.includes(i) ? 'bg-gold' : 'bg-zinc-800'}`} />
                    ))}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {topics.length > SHOWN && (
        <button onClick={() => setAll(!all)} aria-expanded={all} className="text-sm text-white underline underline-offset-4 mt-3">
          {all ? 'Show fewer' : `Show all ${topics.length} topics`}
        </button>
      )}

      <details className="mt-5 text-sm">
        <summary className="cursor-pointer text-gray-300 hover:text-white">Open the papers ({papers.length})</summary>
        <ul className="flex flex-wrap gap-x-4 gap-y-2 mt-3">
          {[...papers].reverse().map((p) => (
            <li key={p.when}><a href={p.url} target="_blank" rel="noreferrer" className="text-white underline underline-offset-4">{p.when}</a></li>
          ))}
        </ul>
        <p className="text-xs text-gray-400 mt-3">
          Scans shared by the <a href={BLOG_HOME} target="_blank" rel="noreferrer" className="underline underline-offset-4">Aaradhya Law blog</a>.
        </p>
      </details>
      <p className="text-xs text-gray-400 mt-4 leading-relaxed">
        We read scanned papers by computer, so a topic may be missed or misplaced. A few papers are from the five-year course. All are from before the new criminal laws. Past topics don’t predict your exam.
      </p>
    </section>
  )
}
