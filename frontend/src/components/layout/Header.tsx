import { useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import NotificationBell from './NotificationBell';
import { useAppStore } from '../../store';

const routeMap: Record<string, { title: string; breadcrumb: string[] }> = {
  '/dashboard': { title: 'Dashboard', breadcrumb: ['Home', 'Dashboard'] },
  '/assistant': { title: 'AI Assistant', breadcrumb: ['Home', 'AI Assistant'] },
  '/cases': { title: 'Case Analysis', breadcrumb: ['Home', 'Case Analysis'] },
  '/documents': { title: 'Document Generator', breadcrumb: ['Home', 'Documents'] },
  '/lawyers': { title: 'Find Lawyers', breadcrumb: ['Home', 'Lawyers'] },
  '/research': { title: 'Legal Research', breadcrumb: ['Home', 'Research'] },
  '/admin/requests': { title: 'Access Requests', breadcrumb: ['Home', 'Access Requests'] },
  '/admin/growth': { title: 'Growth', breadcrumb: ['Home', 'Growth'] },
  '/education': { title: 'Legal Education', breadcrumb: ['Home', 'Education'] },
};

export default function Header() {
  const { pathname } = useLocation();
  const user = useAppStore((s) => s.user);
  const route = routeMap[pathname] || { title: 'Lawgic', breadcrumb: ['Home'] };

  return (
    <header className="bg-black border-b border-zinc-800 pl-8 pr-32 py-4 flex items-center justify-between">
      <div>
        <h1 className="text-xl font-serif font-semibold text-white">{route.title}</h1>
        <div className="flex items-center gap-1 text-xs text-gray-400 mt-0.5">
          {route.breadcrumb.map((crumb, idx) => (
            <span key={crumb} className="flex items-center gap-1">
              {idx > 0 && <ChevronRight className="h-3 w-3" />}
              <span className={idx === route.breadcrumb.length - 1 ? 'text-gold font-medium' : ''}>
                {crumb}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <NotificationBell className="text-gray-300 hover:bg-zinc-800" />

        <div className="flex items-center gap-2">
          <div className="w-8 h-8 border border-gold/60 rounded-full flex items-center justify-center text-gold text-sm font-bold">
            {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-medium text-white">{user?.full_name || 'User'}</p>
            <p className="text-xs text-gray-400 capitalize">{user?.user_type || 'client'}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
