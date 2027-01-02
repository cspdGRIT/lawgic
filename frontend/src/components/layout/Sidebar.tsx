import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LayoutDashboard, Compass, Bot, Scale, FileText, Users, Search, GraduationCap, LogOut, CreditCard, Zap, ShieldCheck, HeartHandshake, BookOpenCheck, ArrowLeftRight, CalendarClock, UserPlus, TrendingUp, Library } from 'lucide-react'
import { useAppStore } from '../../store';
import { paymentsAPI, authAPI } from '../../lib/api';
import { useAccess, usePendingRequests } from '../../lib/features';
import { cn } from '../../lib/utils';
import type { Subscription } from '../../types';

interface SidebarProps {
  onClose?: () => void;
}

// roles omitted = shown to everyone. Client-only items are things a citizen seeking
// representation would use — a registered lawyer doesn't need to "find" themselves a
// lawyer or triage their own issue the way a client would.
const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/issue-navigator', feature: 'ai_queries', icon: Compass, label: 'Describe Your Issue', badge: 'New', roles: ['client'] },
  { to: '/legal-aid-check', icon: HeartHandshake, label: 'Free Legal Aid Check', roles: ['client'] },
  { to: '/assistant', feature: 'ai_queries', icon: Bot, label: 'AI Assistant', badge: 'AI' },
  { to: '/cases', feature: 'cases', icon: Scale, label: 'Case Analysis' },
  { to: '/documents', feature: 'documents', icon: FileText, label: 'Documents' },
  { to: '/lawyers', feature: 'lawyer_matches', icon: Users, label: 'Find Lawyers', roles: ['client'] },
  { to: '/research', feature: 'research', icon: Search, label: 'Legal Research' },
  { to: '/education', icon: GraduationCap, label: 'Education' },
  { to: '/law-students', icon: Library, label: 'Law Students', badge: 'New' },
  { to: '/rights', icon: BookOpenCheck, label: 'Know Your Rights' },
  { to: '/cheque-bounce', icon: CalendarClock, label: 'Cheque Bounce Kit' },
  { to: '/sections', icon: ArrowLeftRight, label: 'Old & New Sections' },
  { to: '/pricing', icon: CreditCard, label: 'Plans & Billing' },
];

const adminNavItems: any[] = [
  { to: '/admin/requests', icon: ShieldCheck, label: 'Access Requests' },
  { to: '/admin/access', icon: UserPlus, label: 'Users & Invite Links' },
  { to: '/admin/growth', icon: TrendingUp, label: 'Growth' },
];

const PLAN_BADGE_CLASS: Record<string, string> = {
  free:  'bg-gray-700 text-gray-300',
  pro:   'bg-gold text-black',
  firm:  'bg-white text-black',
};

export default function Sidebar({ onClose }: SidebarProps) {
  const { user, logout } = useAppStore();
  const navigate = useNavigate();

  const { data: sub } = useQuery<Subscription>({
    queryKey: ['subscription'],
    queryFn: paymentsAPI.subscription,
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  });
  const currentPlan = sub?.plan ?? 'free';

  const { access, has, forRole, isExplorer } = useAccess();
  const { pending } = usePendingRequests();
  // Admins and invited accounts aren't really "on" the subscription row's plan.
  const badge =
    user?.user_type === 'admin' ? 'admin'
    : isExplorer ? 'explorer'
    : access?.has_grant && currentPlan === 'free' ? access.grant_plan ?? 'invited'
    : currentPlan;

  const handleLogout = async () => {
    try { await authAPI.logout() } catch { /* ignore — cookie cleared server-side best-effort */ }
    logout();
    navigate('/login');
  };

  return (
    <div className="flex flex-col h-full bg-[#0b0b0d] border-r border-zinc-800 text-white w-64">
      {/* Logo */}
      <div className="px-6 py-5 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <Scale className="h-6 w-6 text-gold" />
          <span className="text-xl font-serif font-bold tracking-wide">LAWGIC</span>
        </div>
        <p className="text-xs text-gray-400 mt-1">The Legal AId</p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems
          .filter((item: any) => forRole(item.roles) && has(item.feature))
          .concat(
            user?.user_type === 'admin'
              ? adminNavItems.map((item) => (item.to === '/admin/requests' && pending.length ? { ...item, badge: pending.length } : item))
              : ([] as any[]),
          )
          .map(({ to, icon: Icon, label, badge }: any) => (
          <NavLink
            key={to}
            to={to}
            onClick={onClose}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors group',
                isActive
                  ? 'frame frame-sm [--cut:9px] [--frame-cut:9px] [--frame-bg:#18181b] text-white'
                  : 'rounded text-gray-300 hover:bg-zinc-900 hover:text-white'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={cn('h-4 w-4 flex-shrink-0', isActive ? 'text-gold' : 'text-gray-400 group-hover:text-white')} />
                <span className="flex-1">{label}</span>
                {badge && (
                  <span className={cn(
                    'text-xs px-1.5 py-0.5 rounded font-semibold',
                    isActive ? 'bg-zinc-700 text-white' : 'bg-zinc-800 text-gray-300'
                  )}>
                    {badge}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User section */}
      <div className="border-t border-zinc-800 p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-9 h-9 border border-gold/60 text-gold rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
            {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{user?.full_name || 'User'}</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={cn('text-xs px-1.5 py-0.5 rounded font-semibold uppercase', PLAN_BADGE_CLASS[badge] ?? PLAN_BADGE_CLASS.free)}>
                {badge}
              </span>
              {isExplorer && (
                <button
                  onClick={() => { navigate('/access-pending'); onClose?.(); }}
                  className="text-xs text-gold hover:text-white flex items-center gap-0.5"
                >
                  <Zap className="w-3 h-3" />
                  Get access
                </button>
              )}
              {user?.user_type !== 'admin' && !isExplorer && (
                <button
                  onClick={() => { navigate('/access-pending'); onClose?.(); }}
                  className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-white transition-colors"
                  title="Buy credits"
                >
                  <CreditCard className="w-3 h-3" aria-hidden="true" /> <span className="sr-only">Credits: </span>{access?.credit_balance ?? 0}
                </button>
              )}
              {badge === 'free' && (
                <button
                  onClick={() => { navigate('/pricing'); onClose?.(); }}
                  className="text-xs text-gold hover:text-white flex items-center gap-0.5"
                >
                  <Zap className="w-3 h-3" />
                  Upgrade
                </button>
              )}
            </div>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 text-gray-400 hover:text-white text-xs transition-colors w-full px-2 py-1.5 rounded hover:bg-zinc-900"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );
}
