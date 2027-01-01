import { TriangleAlert } from 'lucide-react'

// Templates whose cited law was corrected, and when. Documents saved before that still
// have the old wording. Move the date if the release is later.
const TEMPLATES = ['bail_application', 'anticipatory_bail', 'fir_complaint', 'labour_complaint', 'employment_contract']
const CORRECTED_ON = new Date('2027-01-02T00:00:00Z')

export default function LawUpdateNotice({ templateId, createdAt }: { templateId?: string | null; createdAt?: string }) {
  if (!templateId || !createdAt || !TEMPLATES.includes(templateId) || new Date(createdAt) >= CORRECTED_ON) return null
  return (
    <div role="note" className="flex gap-3 bg-yellow-950/60 border border-yellow-800 rounded-sm px-4 py-3 mb-4 text-sm leading-relaxed">
      <TriangleAlert aria-hidden="true" className="w-5 h-5 flex-shrink-0 mt-0.5 text-yellow-400" />
      <p className="text-yellow-100">
        <strong className="font-semibold">This document may cite older law.</strong>{' '}
        We've updated this template since you made it. Create a new one, or ask an advocate to check it before you sign,
        send or file it.
      </p>
    </div>
  )
}
