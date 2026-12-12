import { useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../store/auth';
import { useUi } from '../store/ui';
import { api } from '../lib/api';
import { closeSocket, getSocket } from '../lib/socket';
import Logo from './Logo';
import Footer from './Footer';
import { registerPush, setupBackButton } from '../lib/platform';

export default function Layout() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user, logout, accessToken } = useAuth();
  const { theme, setTheme, lang, setLang } = useUi();
  const path = useLocation().pathname;
  const role0 = user?.role;
  const inShell = (role0 === 'PLATFORM_ADMIN' && path.startsWith('/admin')) || (role0 === 'RENTAL_OWNER' && /^\/(owner|chat|notifications|bookings\/)/.test(path));
  const wide = path === '/' || path === '/login' || path === '/register' || inShell; // landing sections and sidebar shells manage their own container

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
    role === 'RENTAL_OWNER' ? [] // owners navigate with the sidebar (OwnerLayout)
    : role === 'PLATFORM_ADMIN' ? [] // admins navigate with the sidebar (AdminLayout)
    : [['/', t('nav.home')], ['/browse', t('nav.browse')], ...(user ? [['/bookings', t('nav.bookings')], ['/chat', t('nav.messages')], ['/profile', t('nav.profile')]] as [string, string][] : [])];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="hero sticky top-0 z-30 text-white shadow-lg">
        <div className="container-x flex items-center gap-3 py-3">
          <NavLink to="/" className="text-lg font-extrabold tracking-tight"><Logo size={34} /></NavLink>
          <nav className="ms-4 hidden flex-1 gap-1 overflow-x-auto md:flex">
            {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/' || to === '/owner' || to === '/admin'} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${isActive ? 'bg-white text-brand-700 font-semibold' : 'text-white/85 hover:bg-white/15'}`}>{label}</NavLink>)}
          </nav>
          <div className="ms-auto flex items-center gap-2 text-sm">
            {user && <button className="relative" onClick={() => nav('/notifications')} aria-label="notifications">🔔{!!unread.data?.count && <span className="absolute -end-2 -top-2 rounded-full bg-red-600 px-1 text-[10px] text-white">{unread.data.count}</span>}</button>}
            <button className="rounded-lg bg-white/15 px-2 py-1 hover:bg-white/25" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('common.language')}</button>
            <button className="rounded-lg bg-white/15 px-2 py-1 hover:bg-white/25" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('common.dark')}>{theme === 'dark' ? '☀️' : '🌙'}</button>
            {user ? <button className="rounded-lg bg-white/15 px-2 py-1 hover:bg-white/25" onClick={() => { logout(); closeSocket(); qc.clear(); nav('/'); }}>{t('nav.logout')}</button> : <NavLink to="/login" className="rounded-lg bg-white px-3 py-1 font-semibold text-brand-700">{t('nav.login')}</NavLink>}
          </div>
        </div>
      </header>
      <main className={wide ? 'w-full flex-1' : 'container-x flex-1 py-5'}><Outlet /></main>
      <Footer />
      <nav hidden={links.length === 0} className="fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-700 dark:bg-slate-900 md:hidden">
        {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/' || to === '/owner' || to === '/admin'} className={({ isActive }) => `flex-1 whitespace-nowrap px-3 py-3 text-center text-xs ${isActive ? 'font-bold text-brand-600 border-t-2 border-brand-600' : 'text-slate-500'}`}>{label}</NavLink>)}
      </nav>
    </div>
  );
}
