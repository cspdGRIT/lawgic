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
    refetchInterval: user?.user_type === 'explorer' ? 1000 * 30 : false, // notice an approval
  })
  const isExplorer = (data?.user_type ?? user?.user_type) === 'explorer'
  // While loading, or if the status call fails, show everything rather than flash a
  // "not included" screen at people who do have access.
  const has = (feature?: Feature) => !feature || isExplorer || !data?.included_features || data.included_features.includes(feature)
  // Clients' screens are what an explorer should see, too.
  const forRole = (roles?: string[]) =>
    !roles || user?.user_type === 'admin' || roles.includes(isExplorer ? 'client' : user?.user_type ?? '')
  return { access: data, has, forRole, isExplorer }
}

/** Requests waiting for an admin, shown as a count in the menu and under the bell. */
export function usePendingRequests() {
  const isAdmin = useAuthStore((s) => s.user?.user_type === 'admin')
  const { data = [] } = useQuery({
    queryKey: ['admin-access-requests', 'pending'],
    queryFn: () => accessAPI.adminListRequests('pending'),
    enabled: isAdmin,
    refetchInterval: 1000 * 30,
    staleTime: 1000 * 15,
  })
  return { isAdmin, pending: data }
}
