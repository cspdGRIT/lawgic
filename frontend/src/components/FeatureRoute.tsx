import { Link } from 'react-router-dom'
import { featureLabel, useAccess } from '../lib/features'
import type { Feature } from '../types'

export default function FeatureRoute({ feature, children }: { feature: Feature; children: React.ReactNode }) {
  const { has, isExplorer } = useAccess()
  if (isExplorer) {
    return (
      <>
        <div className="max-w-5xl mx-auto mb-6 bg-zinc-900 border border-zinc-700 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-300">
            You're exploring. {featureLabel(feature)} needs paid access, from ₹49.
          </p>
          <Link
            to="/access-pending"
            className="bg-white text-black font-semibold px-4 py-2 rounded-lg text-sm hover:bg-gray-100 transition-colors"
          >
            Get access
          </Link>
        </div>
        {/* The lawyer list is itself paid data, so there's no page to look around. */}
        {feature !== 'lawyer_matches' && children}
      </>
    )
  }
  if (has(feature)) return <>{children}</>

  return (
    <div className="max-w-md mx-auto text-center py-20">
      <h1 className="font-serif text-2xl font-bold text-white">{featureLabel(feature)} isn't included</h1>
      <p className="text-gray-400 text-sm mt-3">
        Your current access doesn't cover this. Choose a plan to add it, or ask whoever invited you.
      </p>
      <Link
        to="/pricing"
        className="inline-block mt-6 bg-white text-black font-semibold px-5 py-2.5 rounded-lg text-sm hover:bg-gray-100 transition-colors"
      >
        See plans
      </Link>
    </div>
  )
}
