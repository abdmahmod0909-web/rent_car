import { useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../store/auth';
import { useUi } from '../store/ui';
import { api } from '../lib/api';
import { closeSocket, getSocket } from '../lib/socket';
import { registerPush, setupBackButton } from '../lib/platform';

export default function Layout() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user, logout, accessToken } = useAuth();
  const { theme, setTheme, lang, setLang } = useUi();

  const unread = useQuery({ queryKey: ['unread'], queryFn: async () => (await api.get('/notifications/unread-count')).data, enabled: !!user, refetchInterval: 60_000 });

  useEffect(() => {
    void setupBackButton(() => { if (window.history.length > 1) { window.history.back(); return true; } return false; });
  }, []);
  useEffect(() => {
    if (!accessToken) return;
    const s = getSocket();
    const bump = () => { void qc.invalidateQueries({ queryKey: ['unread'] }); void qc.invalidateQueries({ queryKey: ['conversations'] }); };
    s?.on('notification:new', bump); s?.on('message:new', bump);
    void registerPush((token, platform) => api.post('/notifications/devices', { token, platform }));
    return () => { s?.off('notification:new', bump); s?.off('message:new', bump); };
  }, [accessToken, qc]);

  const role = user?.role;
  const links: [string, string][] =
    role === 'RENTAL_OWNER' ? [['/owner', t('nav.dashboard')], ['/owner/cars', t('nav.cars')], ['/owner/orders', t('nav.orders')], ['/owner/map', t('nav.map')], ['/chat', t('nav.messages')], ['/owner/store', t('nav.store')]]
    : role === 'PLATFORM_ADMIN' ? [['/admin', t('nav.dashboard')], ['/admin/stores', t('nav.stores')], ['/admin/users', t('nav.users')], ['/admin/orders', t('nav.orders')], ['/admin/payments', t('nav.payments')], ['/admin/disputes', t('nav.disputes')], ['/admin/contract', t('nav.contract')], ['/admin/settings', t('nav.settings')], ['/admin/audit', t('nav.audit')]]
    : [['/', t('nav.browse')], ...(user ? [['/bookings', t('nav.bookings')], ['/chat', t('nav.messages')], ['/profile', t('nav.profile')]] as [string, string][] : [])];

  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-700 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <NavLink to="/" className="text-lg font-bold text-brand-700 dark:text-brand-500">🚗 {t('app')}</NavLink>
          <nav className="ms-4 hidden flex-1 gap-1 overflow-x-auto md:flex">
            {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/' || to === '/owner' || to === '/admin'} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${isActive ? 'bg-brand-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>{label}</NavLink>)}
          </nav>
          <div className="ms-auto flex items-center gap-2 text-sm">
            {user && <button className="relative" onClick={() => nav('/notifications')} aria-label="notifications">🔔{!!unread.data?.count && <span className="absolute -end-2 -top-2 rounded-full bg-red-600 px-1 text-[10px] text-white">{unread.data.count}</span>}</button>}
            <button className="btn-ghost px-2 py-1" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('common.language')}</button>
            <button className="btn-ghost px-2 py-1" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('common.dark')}>{theme === 'dark' ? '☀️' : '🌙'}</button>
            {user ? <button className="btn-ghost px-2 py-1" onClick={() => { logout(); closeSocket(); qc.clear(); nav('/'); }}>{t('nav.logout')}</button> : <NavLink to="/login" className="btn-primary px-3 py-1">{t('nav.login')}</NavLink>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5"><Outlet /></main>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-700 dark:bg-slate-900 md:hidden">
        {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/' || to === '/owner' || to === '/admin'} className={({ isActive }) => `flex-1 whitespace-nowrap px-3 py-3 text-center text-xs ${isActive ? 'font-bold text-brand-600' : 'text-slate-500'}`}>{label}</NavLink>)}
      </nav>
    </div>
  );
}
