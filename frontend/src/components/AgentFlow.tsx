import { useEffect, useState } from 'react'
import { BookOpen, FileText, Languages, MessageCircle, Pause, Play, Route, Scale, Check, type LucideIcon } from 'lucide-react'
import { clsx } from 'clsx'
import './AgentFlow.css'

interface Specialist { name: string; icon: LucideIcon; question: string; result: string; points: string[] }

// The chat's real specialists (backend/app/agents/graph.py), minus lawyer matching,
// which isn't open yet. The results say what each one returns, not what the law is.
const SPECIALISTS: Specialist[] = [
  {
    name: 'Case analysis', icon: Scale,
    question: 'My builder is two years late handing over my flat.',
    result: 'Your case, assessed', points: ['Strengths and risks', 'A strategy to consider', 'Your next steps'],
  },
  {
    name: 'Legal research', icon: BookOpen,
    question: 'What does the law say about a bounced cheque?',
    result: 'The law, explained', points: ['Laws that may apply', 'What they mean in plain words', 'Related cases to read'],
  },
  {
    name: 'Document drafting', icon: FileText,
    question: 'Draft a notice to my landlord about my deposit.',
    result: 'A draft to review', points: ['Written from your details', 'In a formal legal format', 'Ready for an advocate to check'],
  },
  {
    name: 'Translation', icon: Languages,
    question: 'Put this court notice into Tamil for me.',
    result: 'In your language', points: ['22 Indian languages', 'Legal terms kept precise', 'Names and numbers unchanged'],
  },
  {
    name: 'Legal guidance', icon: MessageCircle,
    question: 'The police will not register my complaint. What now?',
    result: 'A clear answer', points: ['Your rights in plain words', 'Who you can approach', 'What to do first'],
  },
]

// How long each stage stays up: question, router, specialist, result
const STAGE_MS = [1100, 1000, 1200, 3600]
const LAST_STAGE = STAGE_MS.length - 1

/** The lines between two boxes, with the one in use drawn over them in gold. */
function Lines({ paths, active, lit }: { paths: string[]; active: number; lit: boolean }) {
  const svg = { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }
  return (
    <div className="af-lines" aria-hidden="true">
      <svg {...svg}>{paths.map((d) => <path key={d} d={d} />)}</svg>
      {lit && <svg key={active} {...svg} className="af-beam"><path d={paths[active] ?? paths[0]} /></svg>}
    </div>
  )
}

const rows = SPECIALISTS.map((_, i) => ((i + 0.5) / SPECIALISTS.length) * 100)
const STRAIGHT = ['M0 50 L100 50']
const FAN_OUT = rows.map((y) => `M0 50 C50 50 50 ${y} 100 ${y}`)
const FAN_IN = rows.map((y) => `M0 ${y} C50 ${y} 50 50 100 50`)

export default function AgentFlow() {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [active, setActive] = useState(0)
  const [stage, setStage] = useState(still ? LAST_STAGE : 0)
  const [playing, setPlaying] = useState(!still)

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      if (stage < LAST_STAGE) return setStage(stage + 1)
      setStage(0)
      setActive((active + 1) % SPECIALISTS.length)
    }, STAGE_MS[stage])
    return () => clearTimeout(timer)
  }, [playing, stage, active])

  function choose(i: number) {
    setPlaying(false)
    setActive(i)
    setStage(LAST_STAGE)
  }

  return (
    <div className="relative rounded-3xl border border-zinc-800 bg-zinc-950/80 p-5 sm:p-8 text-left shadow-2xl">
      <div className="flex items-center justify-between mb-6">
        <p className="text-sm text-gray-400">
          <span className="text-white font-semibold">Watch the agents work.</span>{' '}
          <span className="hidden sm:inline">Pick a specialist to see an example.</span>
        </p>
        <button
          onClick={() => setPlaying(!playing)}
          aria-label={playing ? 'Pause the example' : 'Play the example'}
          className="p-2 rounded-full border border-zinc-700 text-gray-300 hover:text-white hover:border-zinc-500 transition-colors"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="af-grid">
        <div className={clsx('af-box', stage === 0 && 'af-on')}>
          <p className="af-label">You ask</p>
          <div className="af-stack">
            {SPECIALISTS.map((s, i) => (
              <p key={s.name} className={clsx('text-white text-[15px] leading-snug', i !== active && 'invisible')}>“{s.question}”</p>
            ))}
          </div>
        </div>

        <Lines paths={STRAIGHT} active={active} lit={stage >= 1} />

        <div className={clsx('af-box text-center', stage === 1 && 'af-on')}>
          <Route className="h-6 w-6 text-gold mx-auto mb-2" aria-hidden="true" />
          <p className="text-white font-semibold text-sm">Router agent</p>
          <p className="text-gray-400 text-xs mt-1">Works out what you need</p>
        </div>

        <Lines paths={FAN_OUT} active={active} lit={stage >= 2} />

        <div className="af-specialists">
          {SPECIALISTS.map(({ name, icon: Icon }, i) => (
            <button
              key={name}
              onClick={() => choose(i)}
              aria-pressed={i === active}
              className={clsx('af-agent', i === active && stage >= 2 && 'af-on')}
            >
              <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>

        <Lines paths={FAN_IN} active={active} lit={stage >= 3} />

        <div className={clsx('af-box', stage === 3 && 'af-on')}>
          <p className="af-label">You get</p>
          <div className="af-stack">
            {SPECIALISTS.map((s, i) => (
              <div key={s.name} className={clsx('af-result', (i !== active || stage < 3) && 'af-hidden')}>
                <p className="font-serif text-lg font-semibold text-white mb-2">{s.result}</p>
                <ul className="space-y-1.5">
                  {s.points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-sm text-gray-300">
                      <Check className="h-4 w-4 text-gold flex-shrink-0 mt-0.5" aria-hidden="true" />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
