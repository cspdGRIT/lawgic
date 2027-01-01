// Carries details from a public page to the document form, through sign-in if needed.
// Session storage, so they stay in this tab and go when it closes.
const KEY = 'lawgic:draft'

interface Draft {
  templateId: string
  form: Record<string, string>
}

export function saveDraft(draft: Draft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft))
  } catch {
    /* storage blocked: the form just opens empty */
  }
}

export function readDraft(): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || 'null')
  } catch {
    return null
  }
}

export const hasDraft = () => readDraft() !== null

export function clearDraft() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* nothing stored */
  }
}
