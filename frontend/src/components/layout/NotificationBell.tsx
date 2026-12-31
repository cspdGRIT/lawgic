import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { usePendingRequests } from '../../lib/features'
import { cn, formatDate } from '../../lib/utils'

/** Tells an admin about requests waiting for review. Nobody else has notifications yet. */
export default function NotificationBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const { isAdmin, pending } = usePendingRequests()
  if (!isAdmin) return null

  return (
    <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`Notifications: ${pending.length} waiting for review`}
        className={cn('relative p-2 rounded-lg transition-colors', className)}
      >
        <Bell className="h-5 w-5" />
        {pending.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[11px] font-bold rounded-full flex items-center justify-center">
            {pending.length > 99 ? '99+' : pending.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 z-40 w-72 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl overflow-hidden">
            {pending.length === 0 && <p className="p-4 text-sm text-gray-400">Nothing waiting for review.</p>}
            {pending.slice(0, 5).map((r) => (
              <Link
                key={r.id}
                to="/admin/requests"
                onClick={() => setOpen(false)}
                className="block px-4 py-3 border-b border-zinc-800 hover:bg-zinc-800 transition-colors"
              >
                <span className="block text-sm text-white truncate">{r.user_full_name}</span>
                <span className="block text-xs text-gray-400">
                  {r.kind === 'payment' ? `Says they paid ₹${r.amount_rupees}` : `Wants access${r.interest_label ? `: ${r.interest_label}` : ''}`}
                  {' · '}{formatDate(r.created_at)}
                </span>
              </Link>
            ))}
            {pending.length > 0 && (
              <Link to="/admin/requests" onClick={() => setOpen(false)} className="block px-4 py-3 text-sm text-white hover:bg-zinc-800">
                Review all {pending.length}
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  )
}
