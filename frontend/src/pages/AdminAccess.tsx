import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { accessAPI, errorMessage, inviteUrl } from '../lib/api'
import { FEATURES, describeLimits } from '../lib/features'
import { formatDate } from '../lib/utils'
import type { AccessOffer, FeatureLimits, Invite, ManagedUser } from '../types'

const INPUT =
  'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-white transition-colors'
const PRIMARY =
  'bg-white text-black text-sm font-semibold px-4 py-2 rounded-lg hover:bg-gray-100 transition-colors disabled:opacity-50'
const SECONDARY =
  'bg-zinc-800 text-gray-300 text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-zinc-700 transition-colors disabled:opacity-50'
const CARD = 'bg-zinc-900 border border-zinc-800 rounded-2xl p-5'
const ERROR = 'bg-red-950 border border-red-800 text-red-300 rounded-lg px-4 py-3 text-sm'

const DEFAULT_OFFER: AccessOffer = { plan: 'pro', features: null, user_type: 'client', access_days: 30 }
const PLAN_NAMES: Record<string, string> = { free: 'Free', pro: 'Pro', firm: 'Firm' }

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs text-gray-400 mb-1.5">{label}</span>
      {children}
    </label>
  )
}

function OfferFields({ offer, onChange }: { offer: AccessOffer; onChange: (o: AccessOffer) => void }) {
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

function offerIsEmpty(offer: AccessOffer) {
  return !offer.plan && Object.keys(offer.features ?? {}).length === 0
}

function OnceOnly({ title, value }: { title: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div role="status" className="bg-green-950 border border-green-900 rounded-xl p-4">
      <p className="text-green-300 text-sm font-medium">{title}</p>
      <p className="text-green-400/80 text-xs mt-0.5">Copy it now. It can't be shown again.</p>
      <div className="flex items-center gap-3 mt-3">
        <code className="flex-1 min-w-0 break-all text-xs text-white">{value}</code>
        <button
          type="button"
          className={SECONDARY}
          onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

function AccessSummary({ plan, limits }: { plan: string | null; limits: FeatureLimits }) {
  return (
    <p className="text-gray-400 text-xs mt-1">
      {plan ? `${PLAN_NAMES[plan] ?? plan} plan. ` : ''}
      {describeLimits(limits).join(' · ')}
    </p>
  )
}

function InviteLinks() {
  const qc = useQueryClient()
  const [offer, setOffer] = useState<AccessOffer>(DEFAULT_OFFER)
  const [note, setNote] = useState('')
  const [maxUses, setMaxUses] = useState(1)
  const [expiresIn, setExpiresIn] = useState(7)
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-invites'] })

  const { data: invites, isLoading, error } = useQuery<Invite[]>({
    queryKey: ['admin-invites'],
    queryFn: accessAPI.adminListInvites,
  })
  const create = useMutation({
    mutationFn: () =>
      accessAPI.adminCreateInvite({ ...offer, note: note || null, max_uses: maxUses, expires_in_days: expiresIn }),
    onSuccess: refresh,
  })
  const revoke = useMutation({ mutationFn: accessAPI.adminRevokeInvite, onSuccess: refresh })
  const failure = error || create.error || revoke.error

  return (
    <div className="space-y-6">
      <form className={`${CARD} space-y-4`} onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
        <h2 className="text-white font-medium">New invite link</h2>
        <OfferFields offer={offer} onChange={setOffer} />
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Link expires in (days)">
            <input className={INPUT} type="number" min={1} max={90} required value={expiresIn}
              onChange={(e) => setExpiresIn(Number(e.target.value))} />
          </Field>
          <Field label="How many people can join">
            <input className={INPUT} type="number" min={1} max={500} required value={maxUses}
              onChange={(e) => setMaxUses(Number(e.target.value))} />
          </Field>
          <Field label="Private note (only admins see it)">
            <input className={INPUT} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        {failure && <div role="alert" className={ERROR}>{errorMessage(failure, 'Something went wrong. Please try again.')}</div>}
        <button type="submit" className={PRIMARY} disabled={create.isPending || offerIsEmpty(offer)}>
          {create.isPending ? 'Creating...' : 'Create link'}
        </button>
        {create.data && <OnceOnly key={create.data.id} title="Invite link ready" value={inviteUrl(create.data.token)} />}
      </form>

      {isLoading && <p className="text-gray-500 text-sm">Loading...</p>}
      {invites?.length === 0 && <p className="text-gray-500 text-sm">No invite links yet.</p>}
      <div className="space-y-3">
        {invites?.map((i) => (
          <div key={i.id} className={`${CARD} flex items-start justify-between gap-4`}>
            <div className="min-w-0">
              <p className="text-white text-sm font-medium">{i.note || `Link ${i.id}`}</p>
              <AccessSummary plan={i.plan} limits={i.limits} />
              <p className="text-gray-500 text-xs mt-2">
                {i.use_count} of {i.max_uses} joined · expires {formatDate(i.expires_at)} ·{' '}
                {i.access_days ? `${i.access_days} days of access` : 'access has no end date'}
              </p>
            </div>
            {i.status === 'active' ? (
              <button className={SECONDARY} disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>Revoke</button>
            ) : (
              <span className="text-xs text-gray-500 capitalize flex-shrink-0">{i.status.replace('_', ' ')}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function accessPeriod(u: ManagedUser): string {
  if (!u.access_expires_at) return 'access has no end date'
  const end = formatDate(u.access_expires_at)
  return new Date(u.access_expires_at) < new Date() ? `access ended ${end}, now on Free` : `access until ${end}`
}

function Users() {
  const qc = useQueryClient()
  const [offer, setOffer] = useState<AccessOffer>(DEFAULT_OFFER)
  const [login, setLogin] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [editing, setEditing] = useState<{ id: number; offer: AccessOffer } | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-users'] })

  const { data: users, isLoading, error } = useQuery<ManagedUser[]>({
    queryKey: ['admin-users'],
    queryFn: accessAPI.adminListUsers,
  })
  const create = useMutation({
    mutationFn: () => accessAPI.adminCreateUser({ ...offer, login, full_name: fullName, password: password || null }),
    onSuccess: () => { setLogin(''); setFullName(''); setPassword(''); refresh() },
  })
  const setActive = useMutation({
    mutationFn: (v: { id: number; active: boolean }) => accessAPI.adminSetUserActive(v.id, v.active),
    onSuccess: refresh,
  })
  const changeAccess = useMutation({
    mutationFn: (v: { id: number; offer: AccessOffer }) => accessAPI.adminChangeAccess(v.id, v.offer),
    onSuccess: () => { setEditing(null); refresh() },
  })
  const failure = error || create.error || setActive.error || changeAccess.error

  function startEditing(u: ManagedUser) {
    setEditing({
      id: u.id,
      offer: {
        plan: u.plan as AccessOffer['plan'],
        features: u.plan ? null : u.limits,
        user_type: u.user_type,
        access_days: u.access_expires_at ? 30 : null,
      },
    })
  }

  return (
    <div className="space-y-6">
      <form className={`${CARD} space-y-4`} onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
        <h2 className="text-white font-medium">New test user</h2>
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Username or email">
            <input className={INPUT} required autoComplete="off" value={login} onChange={(e) => setLogin(e.target.value)} />
          </Field>
          <Field label="Full name">
            <input className={INPUT} required autoComplete="off" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Password (blank = generate one)">
            <input className={INPUT} type="password" minLength={8} autoComplete="new-password" value={password}
              onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>
        <OfferFields offer={offer} onChange={setOffer} />
        {failure && <div role="alert" className={ERROR}>{errorMessage(failure, 'Something went wrong. Please try again.')}</div>}
        <button type="submit" className={PRIMARY} disabled={create.isPending || offerIsEmpty(offer)}>
          {create.isPending ? 'Creating...' : 'Create user'}
        </button>
        {create.data && (
          <OnceOnly key={create.data.id} title={`Password for ${create.data.login}`} value={create.data.password} />
        )}
      </form>

      {isLoading && <p className="text-gray-500 text-sm">Loading...</p>}
      {users?.length === 0 && <p className="text-gray-500 text-sm">No test users or invited people yet.</p>}
      <div className="space-y-3">
        {users?.map((u) => (
          <div key={u.id} className={CARD}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-white text-sm font-medium">
                  {u.full_name} <span className="text-gray-500 font-normal">{u.login}</span>
                </p>
                <AccessSummary plan={u.plan} limits={u.limits} />
                <p className="text-gray-500 text-xs mt-2">
                  {u.is_active ? 'Active' : 'Deactivated'} · {u.invite_link_id ? 'joined by link' : 'created by admin'} ·{' '}
                  {accessPeriod(u)}
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <button className={SECONDARY} onClick={() => (editing?.id === u.id ? setEditing(null) : startEditing(u))}>
                  {editing?.id === u.id ? 'Cancel' : 'Change access'}
                </button>
                <button className={SECONDARY} disabled={setActive.isPending}
                  onClick={() => setActive.mutate({ id: u.id, active: !u.is_active })}>
                  {u.is_active ? 'Deactivate' : 'Reactivate'}
                </button>
              </div>
            </div>
            {editing?.id === u.id && (
              <div className="mt-4 pt-4 border-t border-zinc-800 space-y-4">
                <OfferFields offer={editing.offer} onChange={(o) => setEditing({ id: u.id, offer: o })} />
                <button className={PRIMARY} disabled={changeAccess.isPending || offerIsEmpty(editing.offer)}
                  onClick={() => changeAccess.mutate(editing)}>
                  Save access
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function AdminAccess() {
  const [tab, setTab] = useState<'links' | 'users'>('links')
  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="font-serif text-2xl font-bold text-white">Users & Invite Links</h1>
      <p className="text-gray-500 text-sm mt-0.5 mb-6">Offer someone specific features, by link or with a ready-made account</p>
      <div className="flex bg-zinc-800 rounded-lg p-1 text-sm mb-6 w-fit">
        {([['links', 'Invite links'], ['users', 'Users']] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-md transition-colors ${
              tab === key ? 'bg-white text-black font-semibold' : 'text-gray-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'links' ? <InviteLinks /> : <Users />}
    </div>
  )
}
