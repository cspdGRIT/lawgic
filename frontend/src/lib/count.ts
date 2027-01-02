import { API_BASE } from './api'

// Adds one to an anonymous daily total (backend/app/services/stats.py). Only the name of
// the page is sent: no id, no cookie, no details. Each is counted once per browser tab.
const COUNTED = 'lawgic:counted'
const SKIP = 'lawgic:no-count'

const PAGES: [string, string][] = [
  ['/cheque-bounce', 'cheque-bounce'], ['/sections', 'sections'], ['/rights', 'rights'], ['/law-students', 'law-students'], ['/register', 'register'],
]

export function countOnce(event: string) {
  try {
    if (navigator.webdriver || localStorage.getItem(SKIP)) return
    const counted = (sessionStorage.getItem(COUNTED) || '').split(',')
    if (counted.includes(event)) return
    sessionStorage.setItem(COUNTED, [...counted, event].join(','))
  } catch {
    return // storage blocked: we couldn't tell a repeat from a new visit, so don't count
  }
  fetch(`${API_BASE}/api/v1/stats/${event}`, { method: 'POST', keepalive: true, credentials: 'omit' }).catch(() => {})
}

export function countPage(pathname: string) {
  countOnce('visit')
  const page = pathname === '/' ? 'home' : PAGES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`))?.[1]
  if (page) countOnce(page)
}

/** An admin's own browser isn't a visitor. */
export function stopCounting() {
  try {
    localStorage.setItem(SKIP, '1')
  } catch {
    /* storage blocked: nothing is counted anyway */
  }
}
