import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage, studyAPI, type StudySource } from '../lib/api'
import { useAuthStore } from '../store'

interface Turn {
  question: string
  answer?: string
  sources?: StudySource[]
}

interface Problem {
  text: string
  /** Set when a credit would pay for the question that was refused. */
  canUseCredit?: boolean
  needsPlan?: boolean
}

const MAX_HISTORY = 6

interface Props {
  subject?: string
  course: string
  question: string
  onQuestion: (question: string) => void
  inputRef: React.RefObject<HTMLTextAreaElement>
  examples: string[]
}

/** Questions and answers from the study notes. One question uses one AI Assistant message. */
export default function StudyHelper({ subject, course, question, onQuestion, inputRef, examples }: Props) {
  const { isAuthenticated, authInitialized, user } = useAuthStore()
  const queryClient = useQueryClient()
  const [turns, setTurns] = useState<Turn[]>([])
  const [waiting, setWaiting] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const busy = useRef(false)

  async function ask(useCredit = false) {
    const text = question.trim()
    if (text.length < 3 || busy.current) return
    if (user?.user_type === 'explorer') {
      window.dispatchEvent(new Event('lawgic:access-pending'))
      return
    }
    busy.current = true
    setWaiting(true)
    setProblem(null)
    const answered = turns.filter((t) => t.answer)
    setTurns([...answered, { question: text }])
    const history = answered
      .flatMap((t) => [{ role: 'user', content: t.question }, { role: 'assistant', content: t.answer!.slice(0, 6000) }])
      .slice(-MAX_HISTORY)
    try {
      const { answer, sources } = await studyAPI.ask({ question: text, subject, history, use_credit: useCredit })
      setTurns([...answered, { question: text, answer, sources }])
      onQuestion('')
    } catch (err) {
      setTurns(answered) // the question stays in the box, ready to send again
      const detail = (err as any)?.response?.data?.detail
      const needsCredit = detail?.error === 'chat_credit_needed'
      setProblem({
        text: errorMessage(err, 'The study helper did not answer. Please try again in a minute.'),
        canUseCredit: needsCredit && detail.credit_balance > 0,
        needsPlan: needsCredit,
      })
    } finally {
      busy.current = false
      setWaiting(false)
      queryClient.invalidateQueries({ queryKey: ['access-status'] })
    }
  }

  return (
    <section id="study-helper" aria-labelledby="study-helper-title" className="frame frame-focus p-5 sm:p-6 scroll-mt-20">
      <h2 id="study-helper-title" className="font-serif text-xl font-bold text-white">Ask the study helper</h2>
      <p className="text-sm text-gray-300 mt-1">
        It answers from these notes and shows which ones it used. AI can be wrong, so check sections and cases in the bare Act.
      </p>

      <div aria-live="polite" className="space-y-6 mt-5 empty:mt-0">
        {turns.map((t, i) => (
          <div key={i}>
            <p className="text-white font-semibold text-sm">{t.question}</p>
            {t.answer ? (
              <>
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-300 mt-2">{t.answer.replace(/\*\*/g, '')}</p>
                {!!t.sources?.length && (
                  <p className="text-xs text-gray-400 mt-3">
                    Notes used:{' '}
                    {t.sources.map((s, n) => (
                      <span key={`${s.subject}-${s.unit}`}>
                        {n > 0 && ', '}
                        <Link to={`/law-students/${s.subject}?course=${course}#unit-${s.unit}`} className="underline underline-offset-4 hover:text-white">
                          {s.title}, {s.unit_title}
                        </Link>
                      </span>
                    ))}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-gray-400 mt-2">Writing an answer...</p>
            )}
          </div>
        ))}
      </div>

      {problem && (
        <div role="alert" className="border border-yellow-800 bg-yellow-950/60 text-yellow-100 rounded-sm px-4 py-3 text-sm mt-5">
          <p>{problem.text}</p>
          {problem.needsPlan && (
            <div className="flex flex-wrap gap-2 mt-3">
              {problem.canUseCredit && (
                <button onClick={() => ask(true)} className="cut-btn cut-btn-sm text-black text-xs font-semibold px-4 py-2">Use 1 credit and send</button>
              )}
              <Link to="/pricing" className="cut-btn cut-btn-dark cut-btn-sm text-white text-xs font-semibold px-4 py-2">See plans</Link>
            </div>
          )}
        </div>
      )}

      {authInitialized && !isAuthenticated ? (
        <div className="mt-5">
          <p className="text-sm text-gray-300">The notes are free to read. To ask questions, create a free account. It includes 3 questions a month.</p>
          <div className="flex flex-wrap gap-3 mt-4">
            <Link to="/register" className="cut-btn text-black text-sm font-semibold px-5 py-2.5">Create free account</Link>
            <Link to="/login" className="cut-btn cut-btn-dark text-white text-sm font-semibold px-5 py-2.5">Sign in</Link>
          </div>
        </div>
      ) : (
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); ask() }}>
          <label htmlFor="study-question" className="block text-sm text-gray-300 mb-1.5">Your question</label>
          <textarea
            id="study-question"
            ref={inputRef}
            value={question}
            onChange={(e) => onQuestion(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask() } }}
            maxLength={1000}
            rows={3}
            className="field px-4 py-2.5 text-sm"
          />
          <button type="submit" disabled={waiting || !authInitialized || question.trim().length < 3} className="cut-btn text-black text-sm font-semibold px-5 py-2.5 mt-3 disabled:opacity-50">
            {waiting ? 'Writing...' : 'Ask'}
          </button>
          {turns.length === 0 && (
            <div className="flex flex-wrap gap-2 mt-5">
              {examples.map((e) => (
                <button key={e} type="button" onClick={() => { onQuestion(e); inputRef.current?.focus() }} className="text-left text-xs border border-zinc-700 text-gray-300 px-3 py-2 rounded-sm hover:border-zinc-500 hover:text-white transition-colors">{e}</button>
              ))}
            </div>
          )}
        </form>
      )}
    </section>
  )
}
