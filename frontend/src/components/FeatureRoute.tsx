import { Link } from 'react-router-dom'
import { featureLabel, useAccess } from '../lib/features'
import type { Feature } from '../types'

export default function FeatureRoute({ feature, children }: { feature: Feature; children: React.ReactNode }) {
  const { has, isExplorer } = useAccess()
  if (isExplorer) {
    return (
      <>
        <div className="frame frame-sm max-w-5xl mx-auto mb-6 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-300">
            You're exploring. {featureLabel(feature)} needs paid access, from ₹49.
          </p>
          <Link
            to="/access-pending"
            className="cut-btn text-black font-semibold px-4 py-2 text-sm"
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
        className="cut-btn inline-block mt-6 text-black font-semibold px-5 py-2.5 text-sm"
      >
        See plans
      </Link>
    </div>
  )
}
