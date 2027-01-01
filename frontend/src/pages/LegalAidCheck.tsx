import { CircleCheck, Info } from 'lucide-react'
import { useState } from 'react'
import { legalAidAPI } from '../lib/api'

interface Result {
  eligible: boolean
  matched_criteria: string[]
  guidance: string
  helpline: string
  website: string
}

const CRITERIA: { key: string; label: string }[] = [
  { key: 'is_woman', label: 'I am a woman' },
  { key: 'is_child', label: 'This concerns a child (under 18)' },
  { key: 'is_sc_st', label: 'I belong to a Scheduled Caste or Scheduled Tribe' },
  { key: 'is_disabled', label: 'I have a disability' },
  { key: 'is_industrial_workman', label: 'I am an industrial workman' },
  { key: 'is_victim_of_trafficking_or_begar', label: 'I am a victim of trafficking or forced labour' },
  { key: 'is_victim_of_mass_disaster', label: 'I am affected by a flood, drought, earthquake, industrial disaster, or ethnic/caste violence' },
  { key: 'is_in_custody', label: 'I am (or a family member is) in custody, a protective home, or a psychiatric institution' },
]

export default function LegalAidCheck() {
  const [form, setForm] = useState<Record<string, boolean>>({})
  const [income, setIncome] = useState('')
  const [forum, setForum] = useState<'high_court_or_below' | 'supreme_court'>('high_court_or_below')
  const [result, setResult] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleCheck() {
    setLoading(true)
    setError('')
    try {
      const data = await legalAidAPI.checkEligibility({
        ...form,
        annual_income_rupees: income ? Number(income) : undefined,
        forum,
      })
      setResult(data)
    } catch (err: any) {
      console.error(err)
      setError(err.response?.data?.detail || 'Could not check eligibility right now. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="text-center mb-8">
        <h1 className="font-serif text-2xl font-bold text-white mb-2">Free Legal Aid Check</h1>
        <p className="text-gray-400 text-sm">
          India runs a real, government-funded free legal aid program — the National Legal Services
          Authority (NALSA). Many people who qualify have never heard of it. Answer a few questions to
          see if you likely do.
        </p>
      </div>

      {!result ? (
        <div className="frame p-6 space-y-4">
          <p className="text-xs text-gray-400">
            Nothing here is saved or sent anywhere except to compute this result — these answers aren't stored.
          </p>
          {error && (
            <div className="bg-red-950 border border-red-800 text-red-300 px-4 py-3 text-sm rounded-sm">{error}</div>
          )}
          {CRITERIA.map((c) => (
            <label key={c.key} className="flex items-center gap-3 text-sm text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={!!form[c.key]}
                onChange={(e) => setForm({ ...form, [c.key]: e.target.checked })}
                className="w-4 h-4 accent-white"
              />
              {c.label}
            </label>
          ))}

          <div className="pt-2">
            <label className="block text-sm text-gray-400 mb-1.5">Your annual income (₹, optional)</label>
            <input
              type="number"
              value={income}
              onChange={(e) => setIncome(e.target.value)}
              placeholder="e.g. 200000"
              className="field px-4 py-2.5"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-400 mb-1.5">Which court would your matter go to?</label>
            <select aria-label="Which court would your matter go to?"
              value={forum}
              onChange={(e) => setForum(e.target.value as typeof forum)}
              className="field px-4 py-2.5"
            >
              <option value="high_court_or_below">District Court / High Court</option>
              <option value="supreme_court">Supreme Court</option>
            </select>
          </div>

          <button
            onClick={handleCheck}
            disabled={loading}
            className="cut-btn w-full text-black font-semibold py-3 text-sm disabled:opacity-50"
          >
            {loading ? 'Checking...' : 'Check eligibility'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className={`rounded-sm p-6 text-center border ${
            result.eligible ? 'bg-green-950 border-green-800' : 'bg-zinc-900 border-zinc-800'
          }`}>
            {result.eligible ? <CircleCheck className="h-9 w-9 text-green-400 mx-auto mb-3" aria-hidden="true" /> : <Info className="h-9 w-9 text-gold mx-auto mb-3" aria-hidden="true" />}
            <h2 className="font-serif text-lg font-bold text-white mb-2">
              {result.eligible ? 'You likely qualify for free legal aid' : 'You may not automatically qualify'}
            </h2>
            <p className="text-gray-400 text-sm">{result.guidance}</p>
          </div>

          {result.matched_criteria.length > 0 && (
            <div className="frame p-5">
              <h3 className="font-sans font-semibold text-white mb-3 text-sm">Matched criteria</h3>
              <ul className="space-y-1.5">
                {result.matched_criteria.map((c, i) => (
                  <li key={i} className="text-gray-400 text-sm flex gap-2"><span className="text-green-500 flex-shrink-0">✓</span>{c}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="frame p-5">
            <h3 className="font-sans font-semibold text-white mb-2 text-sm">Contact NALSA directly</h3>
            <p className="text-gray-400 text-sm mb-3">
              This check is guidance, not a determination — only your local Legal Services Authority can confirm
              eligibility and assign you a free lawyer.
            </p>
            <div className="flex flex-wrap gap-3 text-sm">
              <a href={`tel:${result.helpline}`} className="cut-btn text-black font-semibold px-4 py-2">
                Call {result.helpline} (toll-free)
              </a>
              <a href={result.website} target="_blank" rel="noreferrer" className="cut-btn cut-btn-dark text-white px-4 py-2">
                Visit nalsa.gov.in
              </a>
            </div>
          </div>

          <button
            onClick={() => { setResult(null); setForm({}); setIncome('') }}
            className="text-sm text-gray-400 hover:text-white transition-colors"
          >
            ← Check again
          </button>
        </div>
      )}
    </div>
  )
}
