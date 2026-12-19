import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Bell, Globe, LogOut, Moon, Sun, WifiOff } from 'lucide-react';
import { Ico } from './Icon';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../store/auth';
import { useUi } from '../store/ui';
import { api } from '../lib/api';
import { closeSocket, getSocket } from '../lib/socket';
import Logo from './Logo';
import Footer from './Footer';
import { registerPush, setupBackButton, syncStatusBar } from '../lib/platform';
import { tr } from '../lib/tr';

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
  useEffect(() => { void syncStatusBar(theme === 'dark'); }, [theme]);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => { setOnline(true); void qc.invalidateQueries(); }; const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [qc]);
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

  const icons: Record<string, string> = { '/': '🏢', '/browse': '🔍', '/bookings': '📋', '/chat': '💬', '/profile': '👤' };
  const iconBtn = 'relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 transition duration-fast hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white';

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-screen flex-col">
      <header className="site-header sticky top-0 z-30">
        <div className="container-x flex h-16 items-center gap-2 sm:gap-3">
          <NavLink to="/" aria-label="Rentee" className="shrink-0"><Logo size={30} className="text-zinc-900 dark:text-white" /></NavLink>
          <nav className="ms-3 hidden flex-1 lg:ms-6 items-center gap-1 md:flex">
            {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/' || to === '/owner' || to === '/admin'} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition duration-fast ${isActive ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white' : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'}`}>{label}</NavLink>)}
          </nav>
          <div className="ms-auto flex items-center gap-1 text-sm">
            {user && <button className={iconBtn} onClick={() => nav('/notifications')} aria-label={tr('Notifications')}><Bell className="h-[18px] w-[18px]" />{!!unread.data?.count && <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">{unread.data.count}</span>}</button>}
            <button className={`${iconBtn} w-auto gap-1.5 px-2.5 text-xs font-medium`} onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} aria-label={tr("Language")}><Globe className="h-4 w-4" /><span className="hidden sm:inline md:hidden lg:inline">{t('common.language')}</span></button>
            <button className={iconBtn} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('common.dark')}>{theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}</button>
            {user
              ? <button className={`${iconBtn} w-auto gap-1.5 px-2.5 text-xs font-medium`} aria-label={t('nav.logout')} onClick={() => { logout(); closeSocket(); qc.clear(); nav('/'); }}><LogOut className="h-4 w-4 rtl:-scale-x-100" /><span className="hidden sm:inline md:hidden lg:inline">{t('nav.logout')}</span></button>
              : <NavLink to="/login" className="btn-primary ms-1 h-9 px-3 sm:px-4">{t('nav.login')}</NavLink>}
          </div>
        </div>
        {!online && <div role="status" className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-center text-xs font-medium text-zinc-950"><WifiOff className="h-3.5 w-3.5 shrink-0" />{tr('You are offline. Showing the last loaded data.')}</div>}
      </header>
      <main className={wide ? 'w-full flex-1' : 'container-x flex-1 py-6'}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${lang}-${inShell ? "shell" : path}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}><Outlet /></motion.div>
        </AnimatePresence>
      </main>
      <Footer />
      <nav hidden={links.length === 0} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-zinc-200 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/90 md:hidden">
        {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/' || to === '/owner' || to === '/admin'} className={({ isActive }) => `flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition duration-fast ${isActive ? 'text-brand-600' : 'text-zinc-500'}`}><Ico e={icons[to] ?? '🏢'} className="h-5 w-5" /><span className="max-w-full truncate">{label}</span></NavLink>)}
      </nav>
    </div>
    </MotionConfig>
  );
}
