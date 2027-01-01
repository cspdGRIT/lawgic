// Section 138 deadlines. The same rules as backend/app/services/cheque_bounce.py, kept here
// too so that the public calculator works without the server. Dates are YYYY-MM-DD strings,
// and the day something happens is not counted.

const parse = (d: string) => new Date(`${d}T00:00:00Z`)
const text = (d: Date) => d.toISOString().slice(0, 10)

export function addDays(day: string, days: number): string {
  const d = parse(day)
  d.setUTCDate(d.getUTCDate() + days)
  return text(d)
}

export function addMonths(day: string, months: number): string {
  const d = parse(day)
  const date = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(date, lastDay))
  return text(d)
}

export const daysBetween = (from: string, to: string) => Math.round((+parse(to) - +parse(from)) / 86_400_000)

export const noticeDeadline = (memoReceived: string) => addDays(memoReceived, 30)
export const paymentDeadline = (noticeReceived: string) => addDays(noticeReceived, 15)
export const fileFrom = (noticeReceived: string) => addDays(noticeReceived, 16)
export const fileBy = (noticeReceived: string) => addMonths(fileFrom(noticeReceived), 1)
export const chequeTooOld = (chequeDate: string, presented: string) => presented > addMonths(chequeDate, 3)

/** Today in India, wherever the visitor is. */
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())

export const showDate = (day: string) =>
  parse(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** An all-day calendar file, with alerts a week before and a day before each date. */
export function calendarFile(events: { date: string; title: string }[]): string {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '')
  const plain = (d: string) => d.replace(/-/g, '')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lawgic//Cheque bounce kit//EN',
    ...events.flatMap((e, i) => [
      'BEGIN:VEVENT', `UID:${plain(e.date)}-${i}-${stamp}@lawgic`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${plain(e.date)}`, `DTEND;VALUE=DATE:${plain(addDays(e.date, 1))}`, `SUMMARY:${e.title}`,
      ...['-P7D', '-P1D'].flatMap((t) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e.title}`, `TRIGGER:${t}`, 'END:VALARM']),
      'END:VEVENT',
    ]),
    'END:VCALENDAR', '',
  ].join('\r\n')
}
