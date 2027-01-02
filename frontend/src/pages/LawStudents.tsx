import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import PastPapers from '../components/PastPapers'
import StudyHelper from '../components/StudyHelper'
import { BLOG_HOME, BLOG_LINKS, SYLLABUS, getSubject, semesterOf, semesterPapers, type Course, type Subject } from '../data/lawSchool'
import { useAuthStore } from '../store'
import { ShareButton } from './RightsCards'

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
const COURSES: { key: Course; label: string }[] = [{ key: 'general', label: 'General' }, { key: 'honours', label: 'Honours' }]
const KINDS = [{ key: 'short', label: 'Short answers' }, { key: 'long', label: 'Essay questions' }, { key: 'problem', label: 'Problem questions' }]
const EXAMPLES = ['Explain strict and absolute liability', 'When is culpable homicide not murder?', 'Explain res judicata with an example']

function External({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer" className="text-white underline underline-offset-4">{children}</a>
}

function useCourse() {
  const [params, setParams] = useSearchParams()
  const course: Course = params.get('course') === 'honours' ? 'honours' : 'general'
  const asked = Number(params.get('semester'))
  const semester = Number.isInteger(asked) && asked >= 1 && asked <= 6 ? asked : 1
  const choose = (c: Course, s: number) => setParams({ course: c, semester: String(s) }, { replace: true })
  return { course, semester, choose }
}

function Notice({ course }: { course: Course }) {
  return (
    <p className="text-xs text-gray-400 mt-10 pt-5 border-t border-zinc-800 leading-relaxed">
      These are Lawgic’s own summary notes for revision, not official material and not legal advice. The papers follow{' '}
      <External href={SYLLABUS[course]}>Osmania University’s 2024–25 syllabus</External>. Your college may differ, and laws
      change, so check the bare Act and your own syllabus before an exam.
    </p>
  )
}

function SubjectList() {
  const { course, semester, choose } = useCourse()
  const signedIn = useAuthStore((s) => s.isAuthenticated)
  const [question, setQuestion] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const papers = semesterPapers(course, semester)
  const blog = BLOG_LINKS[semester - 1]

  return (
    <>
      <Link to={signedIn ? '/dashboard' : '/'} className="text-gray-400 hover:text-white transition-colors text-sm">
        ← {signedIn ? 'Dashboard' : 'Lawgic home'}
      </Link>
      <h1 className="font-serif text-3xl font-bold text-white mt-6">Law students: 3-year LL.B.</h1>
      <p className="text-gray-300 mt-3 leading-relaxed">
        Short notes, leading cases and practice questions for every paper, General and Honours, with the new criminal laws
        and labour codes. Free to read.
      </p>

      <div className="flex flex-wrap items-center gap-4 mt-8">
        <div className="flex bg-zinc-800 rounded-sm p-1 text-sm" role="group" aria-label="Course">
          {COURSES.map((c) => (
            <button key={c.key} aria-pressed={course === c.key} onClick={() => choose(c.key, semester)} className={`px-4 py-2 rounded-sm transition-colors ${course === c.key ? 'bg-white text-black font-semibold' : 'text-gray-300 hover:text-white'}`}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Semester">
          <span className="text-sm text-gray-300 mr-2 w-full sm:w-auto">Semester</span>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button key={n} aria-pressed={semester === n} aria-label={`Semester ${n}`} onClick={() => choose(course, n)} className={`w-9 h-9 rounded-sm text-sm transition-colors ${semester === n ? 'bg-gold text-black font-semibold' : 'text-gray-300 hover:bg-zinc-800 hover:text-white'}`}>
              {n}
            </button>
          ))}
        </div>
      </div>

      <ol className="mt-6 divide-y divide-zinc-800 border-y border-zinc-800">
        {papers.map((choices, i) => (
          <li key={choices[0].id} className="flex gap-4 py-4">
            <span className="font-serif text-lg text-gold w-8 flex-shrink-0" aria-label={`Paper ${i + 1}`}>{NUMERALS[i]}</span>
            <div className="min-w-0 space-y-4">
              {choices.length > 1 && <p className="text-xs text-gray-400">Choose one</p>}
              {choices.map((s) => (
                <div key={s.id}>
                  <Link to={`/law-students/${s.id}?course=${course}`} className="text-white font-semibold hover:text-gold transition-colors">
                    {s.title}
                  </Link>
                  {s.subtitle && <span className="text-sm text-gray-400"> · {s.subtitle}</span>}
                  <p className="text-sm text-gray-300 mt-1">{s.about}</p>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>

      <section className="mt-8 text-sm text-gray-300 leading-relaxed">
        <h2 className="font-sans font-semibold text-white mb-2">Past papers and audio for semester {semester}</h2>
        <p>
          The <External href={BLOG_HOME}>Aaradhya Law blog</External> collects{' '}
          <External href={blog.papers}>previous question papers</External>,{' '}
          <External href={blog.questions}>important questions</External> and{' '}
          <External href={blog.audio}>audio explanations</External>. These open on the blog. Much of it is from before the
          new criminal laws, so <Link to="/sections" className="text-white underline underline-offset-4">look up old section numbers</Link> as you revise.
        </p>
      </section>

      <div className="mt-10">
        <StudyHelper course={course} question={question} onQuestion={setQuestion} inputRef={inputRef} examples={EXAMPLES} />
      </div>
      <div className="mt-8"><ShareButton title="Notes for 3-year LL.B. students" url={`${window.location.origin}/law-students`} /></div>
      <Notice course={course} />
    </>
  )
}

function SubjectNotes({ subject }: { subject: Subject }) {
  const { course: chosen } = useCourse()
  // A shared link may name a course that doesn't have this paper.
  const course = semesterOf(chosen, subject.id) ? chosen : chosen === 'general' ? 'honours' : 'general'
  const semester = semesterOf(course, subject.id)!
  const { hash } = useLocation()
  const [question, setQuestion] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const examples = useMemo(() => subject.questions.slice(0, 3).map((q) => q.text), [subject])

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [subject, hash])

  function practise(text: string) {
    setQuestion(text)
    document.getElementById('study-helper')?.scrollIntoView({ block: 'start' })
    inputRef.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <Link to={`/law-students?course=${course}&semester=${semester}`} className="text-gray-400 hover:text-white transition-colors text-sm">
        ← {course === 'honours' ? 'Honours' : 'General'}, semester {semester}
      </Link>
      <h1 className="font-serif text-3xl font-bold text-white mt-6">{subject.title}</h1>
      {subject.subtitle && <p className="text-gold mt-1">{subject.subtitle}</p>}
      <p className="text-gray-300 mt-3 leading-relaxed">{subject.about}</p>

      {subject.update && (
        <div className="border border-yellow-800 bg-yellow-950/60 rounded-sm px-4 py-3 mt-6 text-sm text-yellow-100 leading-relaxed">
          <h2 className="font-sans font-semibold mb-1">What has changed</h2>
          <p>{subject.update}</p>
        </div>
      )}

      <section className="mt-8" aria-labelledby="notes">
        <h2 id="notes" className="font-serif text-xl font-bold text-white mb-2">Notes by unit</h2>
        <ol className="divide-y divide-zinc-800 border-y border-zinc-800">
          {subject.units.map((u, i) => (
            <li key={u.title} id={`unit-${i + 1}`} className="flex gap-4 py-5 scroll-mt-16">
              <span className="font-serif text-lg text-gold w-6 flex-shrink-0" aria-hidden="true">{i + 1}</span>
              <div className="min-w-0">
                <h3 className="font-sans font-semibold text-white">{u.title}</h3>
                <p className="text-sm text-gray-300 mt-1.5 leading-relaxed">{u.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10" aria-labelledby="cases">
        <h2 id="cases" className="font-serif text-xl font-bold text-white mb-4">Remember these</h2>
        <dl className="space-y-4 text-sm">
          {subject.cases.map((c) => (
            <div key={c.name}>
              <dt className="text-white font-semibold">{c.name}</dt>
              <dd className="text-gray-300 mt-0.5 leading-relaxed">{c.point}</dd>
            </div>
          ))}
        </dl>
      </section>

      {subject.past && <PastPapers past={subject.past} onAsk={practise} />}

      <section className="mt-10" aria-labelledby="practice">
        <h2 id="practice" className="font-serif text-xl font-bold text-white mb-1">Practise</h2>
        <p className="text-sm text-gray-400 mb-4">Write your own answer first. Then choose a question to ask the study helper.</p>
        <div className="space-y-6">
          {KINDS.map(({ key, label }) => {
            const list = subject.questions.filter((q) => q.kind === key)
            return list.length > 0 && (
              <div key={key}>
                <h3 className="font-sans text-sm text-gray-400 mb-1">{label}</h3>
                <ul className="divide-y divide-zinc-800">
                  {list.map((q) => (
                    <li key={q.text}>
                      <button onClick={() => practise(q.text)} className="w-full text-left text-sm text-gray-200 py-3 hover:text-gold transition-colors">{q.text}</button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </section>

      <div className="mt-10">
        <StudyHelper subject={subject.id} course={course} question={question} onQuestion={setQuestion} inputRef={inputRef} examples={examples} />
      </div>
      <div className="mt-8"><ShareButton title={`${subject.title}: LL.B. notes`} url={`${window.location.origin}/law-students/${subject.id}?course=${course}`} /></div>
      <Notice course={course} />
    </>
  )
}

export default function LawStudents() {
  const { subject: id } = useParams()
  const subject = id ? getSubject(id) : undefined
  return (
    <main className="min-h-screen bg-black">
      <div className="max-w-3xl mx-auto px-4 py-10">
        {subject ? (
          <SubjectNotes key={subject.id} subject={subject} />
        ) : id ? (
          <div className="py-16 text-center">
            <h1 className="font-serif text-xl font-bold text-white">We don’t have that subject</h1>
            <Link to="/law-students" className="text-white underline text-sm mt-3 inline-block">See all subjects</Link>
          </div>
        ) : (
          <SubjectList />
        )}
      </div>
    </main>
  )
}
