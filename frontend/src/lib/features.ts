import { useQuery } from '@tanstack/react-query'
import { accessAPI } from './api'
import { useAuthStore } from '../store'
import type { AccessStatus, Feature, FeatureLimits } from '../types'

export const FEATURES: { key: Feature; label: string }[] = [
  { key: 'ai_queries', label: 'AI assistant and case analysis' },
  { key: 'cases', label: 'Case management' },
  { key: 'documents', label: 'Document drafting' },
  { key: 'research', label: 'Legal research' },
  { key: 'lawyer_matches', label: 'Lawyer matching' },
]

export function featureLabel(key: string): string {
  return FEATURES.find((f) => f.key === key)?.label ?? key
}

export function describeLimits(limits: FeatureLimits): string[] {
  return FEATURES.filter((f) => f.key in limits).map(({ key, label }) => {
    const limit = limits[key]
    return `${label}: ${limit === -1 ? 'unlimited' : `${limit} a month`}`
  })
}

/** What this account may use. Display only: the API enforces the same rules itself. */
export function useAccess() {
  const user = useAuthStore((s) => s.user)
  const { data } = useQuery<AccessStatus>({
    queryKey: ['access-status'],
    queryFn: accessAPI.status,
    enabled: !!user,
    staleTime: 1000 * 30,
  })
  // While loading, or if the status call fails, show everything rather than flash a
  // "not included" screen at people who do have access.
  const has = (feature?: Feature) => !feature || !data?.included_features || data.included_features.includes(feature)
  return { access: data, has }
}
