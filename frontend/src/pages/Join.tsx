import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { inviteAPI, errorMessage } from '../lib/api'
import { describeLimits } from '../lib/features'
import { useAuthStore } from '../store'
import type { InviteOffer } from '../types'

const INPUT =
  'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-4 py-3 text-white text-sm focus:outline-none focus:border-white transition-colors'

export default function Join() {
  // The token sits after the # so browsers never send it to the web host or in a Referer.
  const token = useLocation().hash.slice(1)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user, authenticate } = useAuthStore()
  const [form, setForm] = useState({ full_name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const { data: offer, error: offerError, isLoading } = useQuery<InviteOffer>({
    queryKey: ['invite-offer', token],
    queryFn: () => inviteAPI.lookup(token),
    enabled: !!token,
    retry: false,
  })

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await inviteAPI.accept({ token, ...form })
      qc.clear() // nothing cached for a previously signed-in account may carry over
      authenticate(res.access_token, res.user)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'Could not create your account. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const problem = !token
    ? 'This invite link is incomplete. Check that you copied all of it.'
    : offerError
      ? errorMessage(offerError, 'Could not check this invite link. Please try again.')
      : ''

  return (
    <div className="min-h-screen bg-black flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link to="/" className="font-serif text-3xl font-bold text-white">Lawgic</Link>
          <p className="mt-3 text-gray-400 text-sm">You've been invited to Lawgic</p>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8">
          {problem ? (
            <div className="text-center">
              <p className="text-white text-sm">{problem}</p>
              <Link to="/register" className="inline-block mt-5 text-sm text-gray-400 hover:text-white underline">
                Create a free account instead
              </Link>
            </div>
          ) : isLoading || !offer ? (
            <p className="text-gray-500 text-sm text-center">Checking your invite...</p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="bg-black border border-zinc-800 rounded-xl p-4">
                <p className="text-white text-sm font-medium">What's included</p>
                <ul className="mt-2 space-y-1 text-sm text-gray-400">
                  {describeLimits(offer.limits).map((line) => <li key={line}>{line}</li>)}
                </ul>
                <p className="mt-3 text-xs text-gray-500">
                  {offer.access_days
                    ? `Lasts ${offer.access_days} days, then your account moves to the Free plan.`
                    : 'No end date.'}
                </p>
              </div>

              {user && (
                <p className="text-yellow-400 text-xs">
                  You're signed in as {user.full_name}. Joining creates a separate account and switches you to it.
                </p>
              )}
              {error && (
                <div role="alert" className="bg-red-950 border border-red-800 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>
              )}

              <div>
                <label htmlFor="join-name" className="block text-sm text-gray-400 mb-1.5">Full name</label>
                <input id="join-name" required autoComplete="name" className={INPUT} value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </div>
              <div>
                <label htmlFor="join-email" className="block text-sm text-gray-400 mb-1.5">Email address</label>
                <input id="join-email" type="email" required autoComplete="email" className={INPUT} value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label htmlFor="join-password" className="block text-sm text-gray-400 mb-1.5">Password (at least 8 characters)</label>
                <input id="join-password" type="password" required minLength={8} autoComplete="new-password" className={INPUT}
                  value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-white text-black font-semibold py-3 rounded-lg text-sm hover:bg-gray-100 transition-colors disabled:opacity-50"
              >
                {loading ? 'Creating account...' : 'Create account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
