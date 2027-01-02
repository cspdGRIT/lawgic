import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useMemo } from 'react'
import {
  BookOpen, BookOpenCheck, BriefcaseBusiness, Compass, FileText, GraduationCap, Library, HeartHandshake, Info, MessageCircle, Scale, Search, UserCheck, type LucideIcon,
} from 'lucide-react'
import { useAuthStore } from '../store'
import { casesAPI, documentsAPI, paymentsAPI } from '../lib/api'
import { formatDate, caseStatusStyle } from '../lib/utils'
import { useAccess } from '../lib/features'
import type { Feature } from '../types'
import ActivityChart from '../components/graphs/ActivityChart'

// roles omitted = shown to everyone — mirrors the same client-only split as the sidebar.
const QUICK_ACTIONS: { label: string; icon: LucideIcon; href: string; desc: string; roles?: string[]; feature?: Feature }[] = [
  { label: 'Describe Your Issue', icon: Compass, href: '/issue-navigator', feature: 'ai_queries', desc: 'Get an action plan', roles: ['client'] },
  { label: 'Analyze a Case', icon: Scale, href: '/cases', feature: 'cases', desc: 'Get AI-powered case strategy' },
  { label: 'Draft Document', icon: FileText, href: '/documents', feature: 'documents', desc: '30 Indian legal templates' },
  { label: 'Ask AI Lawyer', icon: MessageCircle, href: '/assistant', feature: 'ai_queries', desc: 'Chat with Lawgic AI' },
  { label: 'Find Advocate', icon: UserCheck, href: '/lawyers', feature: 'lawyer_matches', desc: 'AI-matched lawyers', roles: ['client'] },
  { label: 'Legal Research', icon: Search, href: '/research', feature: 'research', desc: 'Search statutes & cases' },
  { label: 'Free Legal Aid Check', icon: HeartHandshake, href: '/legal-aid-check', desc: 'See if NALSA covers you free', roles: ['client'] },
  { label: 'Learn Law', icon: GraduationCap, href: '/education', desc: '10 courses on Indian law' },
  { label: 'Law Students', icon: Library, href: '/law-students', desc: 'Notes for the 3-year LL.B.' },
  { label: 'Know Your Rights', icon: BookOpen, href: '/rights', desc: 'Shareable rights guides' },
]

function StatCard({ value, label, icon: Icon }: { value: string | number; label: string; icon: LucideIcon }) {
  return (
    <div className="frame frame-sm p-5">
      <Icon className="h-5 w-5 text-gold" strokeWidth={1.75} aria-hidden="true" />
      <div className="text-2xl sm:text-3xl font-semibold text-white mt-4">{value}</div>
      <div className="text-gray-400 text-sm mt-0.5">{label}</div>
    </div>
  )
}

export default function Dashboard() {
  const user = useAuthStore((s) => s.user)
  const { has, forRole, isExplorer } = useAccess()

  const { data: cases = [] } = useQuery({
    // Its own key: the Cases page keeps a shorter list under ['cases']. Refreshing that
    // refreshes this one too.
    queryKey: ['cases', 'dashboard'],
    queryFn: () => casesAPI.list(1, 100),
    select: (d: any) => d?.items || d || [],
  })

  const { data: documents = [] } = useQuery({
    queryKey: ['documents'],
    queryFn: () => documentsAPI.list(),
    select: (d: any) => d || [],
  })

  const { data: sub } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => paymentsAPI.subscription(),
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  })

  const caseDates = useMemo(() => cases.map((c: any) => c.created_at), [cases])
  const documentDates = useMemo(() => documents.map((d: any) => d.created_at), [documents])

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Welcome */}
      <div>
        <h1 className="font-serif text-3xl font-bold text-white">
          {greeting}, {user?.full_name?.split(' ')[0] || 'there'}
        </h1>
        <p className="text-gray-400 mt-1 text-sm">Your legal command center</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard value={cases.length} label="Cases" icon={Scale} />
        <StatCard value={documents.length} label="Documents" icon={FileText} />
        <StatCard
          value={cases.filter((c: any) => !!c.ai_analysis).length}
          label="Analyzed"
          icon={BookOpenCheck}
        />
        <StatCard
          value={isExplorer ? 'Explorer' : sub ? `${sub.plan.charAt(0).toUpperCase()}${sub.plan.slice(1)}` : '—'}
          label={sub?.status === 'expired' ? 'Subscription (expired)' : 'Subscription'}
          icon={BriefcaseBusiness}
        />
      </div>

      <ActivityChart cases={caseDates} documents={documentDates} />

      {/* Quick actions */}
      <div>
        <h2 className="font-sans font-semibold text-white mb-4">Quick actions</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {QUICK_ACTIONS.filter((a) => forRole(a.roles) && has(a.feature)).map((action) => (
            <Link
              key={action.label}
              to={action.href}
              className="frame frame-sm p-4 sm:p-5"
            >
              <action.icon className="h-5 w-5 text-gold mb-4" strokeWidth={1.75} aria-hidden="true" />
              <div className="font-medium text-white text-sm">{action.label}</div>
              <div className="text-gray-400 text-xs mt-0.5">{action.desc}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent cases + documents */}
      <div className="grid md:grid-cols-2 gap-6">
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-sans font-semibold text-white">Recent Cases</h2>
            <Link to="/cases" className="text-xs text-gray-400 hover:text-white transition-colors">View all →</Link>
          </div>
          <div className="space-y-2">
            {cases.length === 0 && (
              <div className="frame frame-sm p-6 text-center text-gray-400 text-sm">
                No cases yet.{' '}
                <Link to="/cases" className="text-white underline underline-offset-4">
                  Analyze your first case
                </Link>
              </div>
            )}
            {cases.slice(0, 4).map((c: any) => (
              <div key={c.id} className="frame frame-sm p-4">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-white text-sm truncate">{c.title}</div>
                    <div className="text-gray-400 text-xs mt-0.5">{c.case_type} · {formatDate(c.created_at)}</div>
                  </div>
                  <span className={`ml-3 text-xs px-2 py-0.5 rounded-full capitalize flex-shrink-0 ${caseStatusStyle(c.status)}`}>
                    {c.status?.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-sans font-semibold text-white">Recent Documents</h2>
            <Link to="/documents" className="text-xs text-gray-400 hover:text-white transition-colors">View all →</Link>
          </div>
          <div className="space-y-2">
            {documents.length === 0 && (
              <div className="frame frame-sm p-6 text-center text-gray-400 text-sm">
                No documents yet.{' '}
                <Link to="/documents" className="text-white underline underline-offset-4">
                  Draft your first document
                </Link>
              </div>
            )}
            {documents.slice(0, 4).map((d: any) => (
              <div key={d.id} className="frame frame-sm p-4">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-white text-sm truncate">{d.title}</div>
                    <div className="text-gray-400 text-xs mt-0.5">{d.document_type} · {formatDate(d.created_at)}</div>
                  </div>
                  {d.is_ai_generated && (
                    <span className="ml-3 text-xs bg-zinc-800 text-gray-400 px-2 py-0.5 rounded-full flex-shrink-0">AI</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Info banner */}
      <div className="frame p-5 flex items-start gap-4">
        <Info className="h-5 w-5 flex-shrink-0 text-gold" aria-hidden="true" />
        <div>
          <div className="font-medium text-white text-sm">Legal disclaimer</div>
          <div className="text-gray-400 text-xs mt-1 leading-relaxed">
            Lawgic provides AI-assisted legal information and document drafting. This is not a substitute for qualified legal advice. For complex matters or court appearances, always consult a licensed advocate.
          </div>
        </div>
      </div>
    </div>
  )
}
