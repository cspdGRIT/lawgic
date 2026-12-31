import { FEATURES } from '../lib/features'
import type { AccessOffer, FeatureLimits } from '../types'

export const INPUT =
  'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-white transition-colors'

export const DEFAULT_OFFER: AccessOffer = { plan: 'pro', features: null, user_type: 'client', access_days: 30 }

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs text-gray-400 mb-1.5">{label}</span>
      {children}
    </label>
  )
}

export function OfferFields({ offer, onChange }: { offer: AccessOffer; onChange: (o: AccessOffer) => void }) {
  const features: FeatureLimits = offer.features ?? {}
  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="Access">
          <select
            className={INPUT}
            value={offer.plan ?? 'custom'}
            onChange={(e) => {
              const plan = e.target.value
              onChange(
                plan === 'custom'
                  ? { ...offer, plan: null, features: { documents: 10 } }
                  : { ...offer, plan: plan as AccessOffer['plan'], features: null }
              )
            }}
          >
            <option value="custom">Pick features</option>
            <option value="free">Everything in Free</option>
            <option value="pro">Everything in Pro</option>
            <option value="firm">Everything in Firm</option>
          </select>
        </Field>
        <Field label="Account type">
          <select
            className={INPUT}
            value={offer.user_type}
            onChange={(e) => {
              const next = { ...offer, user_type: e.target.value as AccessOffer['user_type'] }
              if (next.user_type === 'lawyer' && next.features) {
                next.features = { ...next.features }
                delete next.features.lawyer_matches
              }
              onChange(next)
            }}
          >
            <option value="client">Client</option>
            <option value="lawyer">Lawyer</option>
          </select>
        </Field>
        <Field label="Access lasts (days, blank = no end)">
          <input
            className={INPUT}
            type="number"
            min={1}
            max={365}
            value={offer.access_days ?? ''}
            onChange={(e) => onChange({ ...offer, access_days: e.target.value ? Number(e.target.value) : null })}
          />
        </Field>
      </div>

      {!offer.plan && (
        <fieldset className="border border-zinc-800 rounded-xl p-4 space-y-3">
          <legend className="text-xs text-gray-400 px-1">Features and monthly limits (-1 = unlimited)</legend>
          {FEATURES.filter((f) => offer.user_type === 'client' || f.key !== 'lawyer_matches').map(({ key, label }) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <label className="flex items-center gap-3 text-sm text-gray-300">
                <input
                  type="checkbox"
                  checked={key in features}
                  onChange={(e) => {
                    const next = { ...features }
                    if (e.target.checked) next[key] = 10
                    else delete next[key]
                    onChange({ ...offer, features: next })
                  }}
                />
                {label}
              </label>
              {key in features && (
                <input
                  aria-label={`${label}: monthly limit`}
                  type="number"
                  min={-1}
                  max={10000}
                  className={`${INPUT} !w-24`}
                  value={features[key]}
                  onChange={(e) => onChange({ ...offer, features: { ...features, [key]: Number(e.target.value) } })}
                />
              )}
            </div>
          ))}
        </fieldset>
      )}
    </div>
  )
}

export function offerIsEmpty(offer: AccessOffer) {
  return !offer.plan && Object.keys(offer.features ?? {}).length === 0
}
