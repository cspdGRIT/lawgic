import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { DEFAULT_OFFER, OfferFields, offerIsEmpty } from '../components/OfferFields'
import { accessAPI, errorMessage } from '../lib/api'
import { formatDate } from '../lib/utils'
import type { AccessOffer } from '../types'

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
]

export default function AdminRequests() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending')

  // The access request being approved, and what it will be given.
  const [offering, setOffering] = useState<{ id: number; offer: AccessOffer } | null>(null)

  const { data: requests, isLoading } = useQuery({
    queryKey: ['admin-access-requests', tab],
    queryFn: () => accessAPI.adminListRequests(tab),
  })

  const approve = useMutation({
    mutationFn: ({ id, offer }: { id: number; offer?: AccessOffer }) => accessAPI.adminApprove(id, offer),
    onSuccess: () => {
      setOffering(null)
      qc.invalidateQueries({ queryKey: ['admin-access-requests'] })
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })
  const reject = useMutation({
    mutationFn: (id: number) => accessAPI.adminReject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-access-requests'] }),
  })

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="font-serif text-2xl font-bold text-white">Access Requests</h1>
        <p className="text-gray-500 text-sm mt-0.5">People asking for access, and UPI payments to confirm</p>
      </div>

      <div className="flex bg-zinc-800 rounded-lg p-1 text-sm mb-6 w-fit">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as typeof tab)}
            className={`px-4 py-2 rounded-md transition-colors ${
              tab === t.key ? 'bg-white text-black font-semibold' : 'text-gray-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {(approve.isError || reject.isError) && (
        <div role="alert" className="bg-red-950 border border-red-800 text-red-300 rounded-lg px-4 py-3 text-sm mb-4">
          {errorMessage(approve.error ?? reject.error, 'That did not work. Please refresh and try again.')}
        </div>
      )}

      {isLoading ? (
        <p className="text-gray-500 text-sm">Loading...</p>
      ) : !requests?.length ? (
        <div className="text-center py-16 bg-zinc-900 border border-zinc-800 rounded-2xl">
          <div className="text-4xl mb-3">📭</div>
          <p className="text-gray-500 text-sm">No {tab} requests</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-white font-medium">
                    {r.user_full_name} <span className="text-gray-500 text-xs font-normal capitalize">({r.user_type})</span>
                  </div>
                  <div className="text-gray-400 text-sm break-words">
                    {r.user_email}
                    {r.user_phone && <> · <a href={`tel:${r.user_phone}`} className="hover:text-white">{r.user_phone}</a></>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-gray-600">
                    <span className="text-gray-400">
                      {r.kind === 'payment'
                        ? `Says they paid ₹${r.amount_rupees} for ${r.credits} credit${r.credits > 1 ? 's' : ''}`
                        : `Not paid yet · wants ${r.interest_label ?? 'access'}`}
                    </span>
                    <span>·</span>
                    <span>{formatDate(r.created_at)}</span>
                    {r.utr_reference && (
                      <>
                        <span>·</span>
                        <span className="font-mono">UTR: {r.utr_reference}</span>
                      </>
                    )}
                  </div>
                  {r.note && <p className="text-gray-400 text-sm mt-2">{r.note}</p>}
                </div>

                {tab === 'pending' ? (
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      onClick={() =>
                        r.kind === 'payment'
                          ? approve.mutate({ id: r.id })
                          : setOffering({
                              id: r.id,
                              offer: { ...DEFAULT_OFFER, user_type: r.user_type === 'lawyer' ? 'lawyer' : 'client' },
                            })
                      }
                      disabled={approve.isPending || reject.isPending}
                      className="bg-white text-black text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors disabled:opacity-50"
                    >
                      {r.kind === 'payment' ? 'Approve' : 'Give access'}
                    </button>
                    <button
                      onClick={() => reject.mutate(r.id)}
                      disabled={approve.isPending || reject.isPending}
                      className="bg-zinc-800 border border-zinc-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-zinc-700 transition-colors disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full capitalize flex-shrink-0 ${
                      r.status === 'approved' ? 'bg-green-950 text-green-400' : 'bg-red-950 text-red-400'
                    }`}
                  >
                    {r.status}
                  </span>
                )}
              </div>

              {offering?.id === r.id && (
                <div className="mt-5 pt-5 border-t border-zinc-800 space-y-4">
                  <OfferFields offer={offering.offer} onChange={(offer) => setOffering({ id: r.id, offer })} />
                  <div className="flex gap-2">
                    <button
                      onClick={() => approve.mutate(offering)}
                      disabled={approve.isPending || offerIsEmpty(offering.offer)}
                      className="bg-white text-black text-sm font-semibold px-4 py-2 rounded-lg hover:bg-gray-100 transition-colors disabled:opacity-50"
                    >
                      {approve.isPending ? 'Approving...' : 'Approve with this access'}
                    </button>
                    <button onClick={() => setOffering(null)} className="text-gray-400 hover:text-white text-sm px-3 py-2">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
