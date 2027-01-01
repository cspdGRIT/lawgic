import { TriangleAlert } from 'lucide-react'

// Content known to cite replaced or wrong law, shown with a notice until an advocate has
// approved corrections. Remove each entry as its content is corrected.
const GUIDES = ['police-stop-arrest', 'consumer-rights', 'wage-labour-rights']
const DOCUMENTS = ['bail_application', 'anticipatory_bail', 'fir_complaint', 'labour_complaint', 'employment_contract']
const LESSONS: Record<string, number[]> = {
  'know-your-rights': [3, 4],
  'cheque-bounce-law': [3],
  'consumer-rights': [1],
  'startup-legal': [5],
  'criminal-procedure': [1, 2, 3, 4, 5],
  'family-law': [2],
  'labour-law': [1, 2, 3, 4],
  'cyber-law': [4],
}
const QUIZZES = ['know-your-rights', 'consumer-rights', 'criminal-procedure', 'family-law', 'labour-law']

interface Props {
  kind: 'guide' | 'document' | 'lesson' | 'quiz'
  id?: string | null
  lesson?: number
}

function isOutdated(p: Props): boolean {
  if (!p.id) return false
  if (p.kind === 'guide') return GUIDES.includes(p.id)
  if (p.kind === 'document') return DOCUMENTS.includes(p.id)
  if (p.kind === 'quiz') return QUIZZES.includes(p.id)
  return p.lesson !== undefined && (LESSONS[p.id]?.includes(p.lesson) ?? false)
}

export default function LawUpdateNotice(props: Props) {
  if (!isOutdated(props)) return null
  return (
    <div role="note" className="flex gap-3 bg-yellow-950/60 border border-yellow-800 rounded-xl px-4 py-3 mb-4 text-sm leading-relaxed">
      <TriangleAlert aria-hidden="true" className="w-5 h-5 flex-shrink-0 mt-0.5 text-yellow-400" />
      <p className="text-yellow-100">
        <strong className="font-semibold">We're updating this {props.kind === 'document' ? 'template' : props.kind}.</strong>{' '}
        {props.kind === 'document'
          ? 'The document may cite laws that have been replaced. Ask an advocate to check it before you sign, send or file it.'
          : 'Some of the law it describes has changed. Check section numbers, limits and court rules with an advocate before you rely on them.'}
      </p>
    </div>
  )
}
