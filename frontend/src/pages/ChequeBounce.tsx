import { CalendarPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  calendarFile, chequeTooOld, daysBetween, fileBy, fileFrom, noticeDeadline, paymentDeadline, showDate, today,
} from '../lib/chequeDates'
import { countOnce } from '../lib/count'
import { saveDraft } from '../lib/draftHandoff'
import { useAuthStore } from '../store'
import { ShareButton } from './RightsCards'

type Field = 'cheque' | 'memo' | 'sent' | 'received'
type Tone = 'good' | 'soon' | 'bad' | 'wait'

const INPUTS: { id: Field; label: string; help?: string }[] = [
  { id: 'cheque', label: 'Date on the cheque' },
  { id: 'memo', label: 'Date the bank told you it bounced', help: 'Usually the day you got the return memo.' },
  { id: 'sent', label: 'Date you sent the notice', help: 'Leave blank if you haven’t sent it.' },
  { id: 'received', label: 'Date they received the notice', help: 'From the post office tracking record.' },
]

const TONES: Record<Tone, string> = {
  good: 'text-green-400', soon: 'text-yellow-400', bad: 'text-red-400', wait: 'text-gray-400',
}

interface Step { title: string; date: string; status: string; tone: Tone; note?: string }

const inDays = (n: number) => (n === 0 ? 'Today is the last day' : n === 1 ? '1 day left' : `${n} days left`)

function timeline(d: Record<Field, string>, now: string): Step[] {
  const steps: Step[] = []
  if (!d.memo) return [
    { title: 'Send the notice', date: 'Within 30 days of hearing from the bank', status: '', tone: 'wait' },
    { title: 'They have 15 days to pay', date: 'From the day they receive the notice', status: '', tone: 'wait' },
    { title: 'File the complaint', date: 'Within one month after those 15 days', status: '', tone: 'wait' },
  ]

  const last = noticeDeadline(d.memo)
  const left = daysBetween(now, last)
  steps.push({
    title: 'Send the notice', date: `By ${showDate(last)}`,
    ...(d.sent
      ? d.sent <= last
        ? { status: 'Sent in time', tone: 'good' as Tone }
        : { status: 'Sent late', tone: 'bad' as Tone, note: 'A complaint based on a late notice usually fails. If the cheque can still be presented again, a new 30 days may run from the later return. Ask an advocate now.' }
      : left >= 0
        ? { status: inDays(left), tone: (left <= 7 ? 'soon' : 'good') as Tone }
        : { status: 'Date has passed', tone: 'bad' as Tone, note: 'You may still be able to present the cheque again within three months of its date, or sue for the money. Ask an advocate now.' }),
  })

  if (!d.received) {
    steps.push(
      { title: 'They have 15 days to pay', date: 'From the day they receive the notice', status: '', tone: 'wait' },
      { title: 'File the complaint', date: 'Within one month after those 15 days', status: 'Add the date they received the notice', tone: 'wait' },
    )
    return steps
  }

  const pay = paymentDeadline(d.received)
  const from = fileFrom(d.received)
  const by = fileBy(d.received)
  const toFile = daysBetween(now, by)
  steps.push(
    { title: 'They have 15 days to pay', date: `Until ${showDate(pay)}`, status: now <= pay ? inDays(daysBetween(now, pay)) : 'Time is over', tone: now <= pay ? 'soon' : 'good' },
    {
      title: 'File the complaint', date: `${showDate(from)} to ${showDate(by)}`,
      ...(now < from
        ? { status: 'Too early to file', tone: 'wait' as Tone, note: 'A complaint filed before their 15 days are over is not valid.' }
        : toFile >= 0
          ? { status: inDays(toFile), tone: (toFile <= 7 ? 'soon' : 'good') as Tone, note: 'Don’t leave it to the last day.' }
          : { status: 'Date has passed', tone: 'bad' as Tone, note: 'The court can accept a late complaint if you show good reason for the delay. Ask an advocate now.' }),
    },
  )
  return steps
}

function problems(d: Record<Field, string>, now: string): string[] {
  const list: string[] = []
  const known = INPUTS.filter((i) => d[i.id])
  known.slice(1).forEach((input, i) => {
    if (d[input.id] < d[known[i].id]) list.push(`“${input.label}” is before “${known[i].label}”. Check both dates.`)
  })
  if (known.some((i) => i.id !== 'cheque' && d[i.id] > now)) list.push('One of these dates is in the future.')
  if (d.cheque && d.memo && chequeTooOld(d.cheque, d.memo))
    list.push('A cheque must be presented within three months of its date. If this one was presented later than that, Section 138 may not apply.')
  return list
}

const PAPERS = [
  'The original cheque', 'The bank’s return memo', 'A signed copy of your notice',
  'The postal receipt and tracking record', 'Their reply, if any',
  'Proof of the debt, such as an invoice, agreement or bank statement',
  'Your evidence on affidavit, which your advocate will prepare',
]

const SOURCES = [
  ['Section 138: the 30 and 15 day limits', 'https://indiankanoon.org/doc/1823824/'],
  ['Econ Antri v. Rom Industries (2013): how the days are counted', 'https://www.lawweb.in/2013/09/computation-of-limitation-in-case-of.html'],
  ['Kaveri Plastics v. Mahdoom Bawa (2025): the notice must demand the exact amount', 'https://www.livelaw.in/supreme-court/s138-ni-act-complaint-not-maintainable-if-demand-notice-didnt-mention-exact-cheque-amount-typo-error-no-defence-supreme-court-304509'],
  ['Sanjabij Tari v. Kishore S. Borcar (2025): the synopsis every complaint needs', 'https://api.sci.gov.in/supremecourt/2009/31112/31112_2009_12_1501_64549_Judgement_25-Sep-2025.pdf'],
]

export default function ChequeBounce() {
  const navigate = useNavigate()
  const { isAuthenticated, authInitialized } = useAuthStore()
  const [dates, setDates] = useState<Record<Field, string>>({ cheque: '', memo: '', sent: '', received: '' })
  const now = today()
  const steps = timeline(dates, now)
  const warnings = problems(dates, now)

  const reminders = [
    ...(dates.memo && !dates.sent ? [{ date: noticeDeadline(dates.memo), title: 'Last day to send the cheque bounce notice' }] : []),
    ...(dates.received ? [
      { date: fileFrom(dates.received), title: 'Cheque bounce: first day you can file the complaint' },
      { date: fileBy(dates.received), title: 'Cheque bounce: last day to file the complaint' },
    ] : []),
  ].filter((r) => r.date >= now)

  function downloadReminders() {
    const url = URL.createObjectURL(new Blob([calendarFile(reminders)], { type: 'text/calendar' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'cheque-bounce-deadlines.ics'
    a.click()
    URL.revokeObjectURL(url)
  }

  function draft(templateId: string) {
    const all: Record<string, string> = {
      cheque_date: dates.cheque, memo_received_date: dates.memo,
      ...(templateId === 'cheque_bounce_complaint' && { notice_sent_date: dates.sent, notice_received_date: dates.received }),
    }
    saveDraft({ templateId, form: Object.fromEntries(Object.entries(all).filter(([, v]) => v)) })
    navigate(authInitialized && !isAuthenticated ? '/register' : '/documents')
  }

  return (
    <main className="min-h-screen bg-black">
      <div className="max-w-3xl mx-auto px-4 py-10">
        <Link to="/" className="text-gray-400 hover:text-white transition-colors text-sm">← Lawgic home</Link>
        <h1 className="font-serif text-3xl font-bold text-white mt-6">Cheque bounced? Know your deadlines</h1>
        <p className="text-gray-300 mt-3 leading-relaxed">
          Section 138 cases are often lost on dates. Enter yours to see the last day for each step, then draft the
          notice or complaint. The calculator is free and needs no account, and your dates stay on your device unless
          you start a draft.
        </p>

        <section className="frame p-5 sm:p-6 mt-8" aria-labelledby="your-dates">
          <h2 id="your-dates" className="font-sans font-semibold text-white mb-4">Your dates</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {INPUTS.map((i) => (
              <div key={i.id}>
                <label htmlFor={`date-${i.id}`} className="block text-sm text-gray-300 mb-1.5">{i.label}</label>
                <input
                  id={`date-${i.id}`}
                  type="date"
                  value={dates[i.id]}
                  onChange={(e) => {
                    setDates({ ...dates, [i.id]: e.target.value })
                    if (e.target.value) countOnce('cheque-dates')
                  }}
                  aria-describedby={i.help ? `help-${i.id}` : undefined}
                  className="field px-4 py-2.5 [color-scheme:dark]"
                />
                {i.help && <p id={`help-${i.id}`} className="text-xs text-gray-400 mt-1.5">{i.help}</p>}
              </div>
            ))}
          </div>
        </section>

        <div aria-live="polite">
          {warnings.map((w) => (
            <p key={w} className="bg-yellow-950/60 border border-yellow-800 text-yellow-100 rounded-sm px-4 py-3 mt-4 text-sm">{w}</p>
          ))}
          <ol className="mt-8 divide-y divide-zinc-800 border-y border-zinc-800" aria-label="Your deadlines">
            {steps.map((s, i) => (
              <li key={s.title} className="py-5 flex gap-4">
                <span className="font-serif text-2xl text-gold w-6 flex-shrink-0" aria-hidden="true">{i + 1}</span>
                <div className="min-w-0">
                  <h2 className="font-sans text-sm text-gray-300">{s.title}</h2>
                  <p className="text-white font-semibold mt-0.5">{s.date}</p>
                  {s.status && <p className={`text-sm mt-1 ${TONES[s.tone]}`}>{s.status}</p>}
                  {s.note && <p className="text-sm text-gray-300 mt-1">{s.note}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
        {reminders.length > 0 && (
          <button onClick={downloadReminders} className="cut-btn cut-btn-dark cut-btn-sm inline-flex items-center gap-2 text-sm text-white px-4 py-2.5 mt-5">
            <CalendarPlus className="h-4 w-4" aria-hidden="true" /> Add to my calendar
          </button>
        )}

        <section className="frame p-6 mt-10">
          <h2 className="font-sans font-semibold text-white">Draft the papers</h2>
          <p className="text-sm text-gray-300 mt-2 leading-relaxed">
            Both use fixed wording filled in with your details, not AI. See part of your draft free with an account. A
            free account also includes 5 full documents a month.
          </p>
          <div className="flex flex-wrap gap-3 mt-5">
            <button onClick={() => draft('cheque_bounce_138')} className={`cut-btn ${dates.sent ? 'cut-btn-dark text-white' : 'text-black'} font-semibold text-sm px-5 py-2.5`}>Draft the notice</button>
            <button onClick={() => draft('cheque_bounce_complaint')} className={`cut-btn ${dates.sent ? 'text-black' : 'cut-btn-dark text-white'} font-semibold text-sm px-5 py-2.5`}>Draft the complaint</button>
          </div>
        </section>

        <section className="mt-10 grid sm:grid-cols-2 gap-8">
          <div>
            <h2 className="font-sans font-semibold text-white mb-3">Papers to keep</h2>
            <ul className="list-disc pl-5 space-y-2 text-sm text-gray-300">{PAPERS.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
          <div className="space-y-6 text-sm text-gray-300 leading-relaxed">
            <div>
              <h2 className="font-sans font-semibold text-white mb-2">Which court?</h2>
              <p>If you deposited the cheque in your account, the Magistrate’s court for your bank branch. Otherwise, the one for their bank branch.</p>
            </div>
            <div>
              <h2 className="font-sans font-semibold text-white mb-2">Notice refused or unclaimed?</h2>
              <p>It can still count as received. Keep the returned envelope, and ask an advocate which date to use.</p>
            </div>
            <div>
              <h2 className="font-sans font-semibold text-white mb-2">Received a notice yourself?</h2>
              <p>You have 15 days from receiving it to pay the cheque amount. If you dispute the debt, see an advocate within that time.</p>
            </div>
          </div>
        </section>

        <div className="mt-10"><ShareButton title="Cheque bounce deadlines" url={`${window.location.origin}/cheque-bounce`} /></div>

        <div className="text-xs text-gray-400 mt-8 pt-5 border-t border-zinc-800 leading-relaxed">
          <p>
            This is general information, not legal advice. Court holidays and unusual facts can change a date, so confirm
            yours with an advocate. Sources:
          </p>
          <ul className="mt-2 space-y-1">
            {SOURCES.map(([label, href]) => (
              <li key={href}><a className="underline hover:text-white" target="_blank" rel="noreferrer" href={href}>{label}</a></li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  )
}
