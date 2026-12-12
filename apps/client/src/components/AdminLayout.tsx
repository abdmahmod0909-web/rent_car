import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';

/** Counts for sidebar badges, shared with the dashboard widgets (same query keys → one request). */
export function useAdminCounts() {
  const overview = useQuery({ queryKey: ['admin-overview'], queryFn: async () => (await api.get('/admin/overview')).data, refetchInterval: 60_000 });
  const disputes = useQuery({ queryKey: ['admin-count', 'disputes'], queryFn: async () => { const d = (await api.get('/admin/disputes', { params: { status: 'OPEN', pageSize: 100 } })).data; return (Array.isArray(d) ? d.length : d.total) as number; }, refetchInterval: 60_000 });
  const cliq = useQuery({ queryKey: ['admin-count', 'cliq'], queryFn: async () => (await api.get('/admin/payments', { params: { method: 'CLIQ', status: 'PENDING', pageSize: 1 } })).data.total as number, refetchInterval: 60_000 });
  return { stores: (overview.data?.pendingStores as number) ?? 0, disputes: disputes.data ?? 0, cliq: cliq.data ?? 0, overview };
}

export default function AdminLayout() {
  const { t } = useTranslation();
  const c = useAdminCounts();
  const groups: { title: string; items: [string, string, string, number?][] }[] = [
    { title: 'Overview', items: [['/admin', '📊', t('nav.dashboard')]] },
    { title: 'Marketplace', items: [['/admin/stores', '🏪', t('nav.stores'), c.stores], ['/admin/users', '👥', t('nav.users')], ['/admin/orders', '📋', t('nav.orders')], ['/admin/disputes', '⚖️', t('nav.disputes'), c.disputes]] },
    { title: 'Finance', items: [['/admin/payments', '💳', t('nav.payments'), c.cliq]] },
    { title: 'Platform', items: [['/admin/contract', '📝', t('nav.contract')], ['/admin/app-updates', '📱', 'App updates'], ['/admin/settings', '⚙️', t('nav.settings')], ['/admin/audit', '🧾', t('nav.audit')]] },
  ];
  const link = ({ isActive }: { isActive: boolean }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${isActive ? 'bg-gradient-to-r from-brand-600 to-brand-500 font-semibold text-white shadow-md shadow-brand-600/30' : 'text-slate-600 hover:bg-brand-50 dark:text-slate-300 dark:hover:bg-slate-800'}`;
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col md:flex-row">
      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-e border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 md:sticky md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:overflow-y-auto">
        {groups.map((g) => (
          <div key={g.title} className="mb-5">
            <div className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{g.title}</div>
            <nav className="space-y-1">
              {g.items.map(([to, icon, label, n]) => (
                <NavLink key={to} to={to} end={to === '/admin'} className={link}>
                  <span className="text-base">{icon}</span><span className="flex-1">{label}</span>
                  {!!n && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{n}</span>}
                </NavLink>
              ))}
            </nav>
          </div>
        ))}
      </aside>
      {/* mobile: horizontal tab bar */}
      <nav className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900 md:hidden">
        {groups.flatMap((g) => g.items).map(([to, icon, label, n]) => (
          <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => `flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs ${isActive ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{icon} {label}{!!n && <b className="ms-1 rounded-full bg-red-500 px-1.5 text-white">{n}</b>}</NavLink>
        ))}
      </nav>
      <section className="min-w-0 flex-1 p-4 md:p-6"><Outlet /></section>
    </div>
  );
}
