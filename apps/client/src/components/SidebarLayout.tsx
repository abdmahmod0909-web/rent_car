import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { Ico, ChevronBack, ChevronForward } from './Icon';
import { tr } from '../lib/tr';

export interface NavGroup { title: string; items: [to: string, icon: string, label: string, badge?: number][] }

/** Shell with a collapsible sidebar (tab bar on phones) next to the page content. Collapse chevron mirrors in RTL. */
export default function SidebarLayout({ groups, exact, header }: { groups: NavGroup[]; exact: string; header?: React.ReactNode }) {
  const { t } = useTranslation();
  const path = useLocation().pathname;
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rentgo-sidebar') === '1');
  const toggle = () => setCollapsed((c) => { localStorage.setItem('rentgo-sidebar', c ? '0' : '1'); return !c; });
  const all = groups.flatMap((g) => g.items);
  const link = ({ isActive }: { isActive: boolean }) => `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition duration-fast ${isActive ? 'bg-brand-600/10 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'}`;
  return (
    <div className="container-x py-6">
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <aside className={`card hidden shrink-0 p-3 transition-[width] duration-base md:sticky md:top-20 md:block md:max-h-[calc(100vh-6rem)] md:overflow-y-auto ${collapsed ? 'w-[4.25rem]' : 'w-64'}`}>
          <button onClick={toggle} aria-label={collapsed ? tr('Expand sidebar') : tr('Collapse sidebar')} className="mb-2 ms-auto flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            {collapsed ? <ChevronForward className="h-4 w-4" /> : <ChevronBack className="h-4 w-4" />}
          </button>
          {!collapsed && header}
          {groups.map((g) => (
            <div key={g.title} className="mb-4 last:mb-0">
              {!collapsed && <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{g.title}</div>}
              <nav className="space-y-0.5">
                {g.items.map(([to, icon, label, n]) => (
                  <NavLink key={to} to={to} end={to === exact} className={link} title={collapsed ? label : undefined}>
                    <Ico e={icon} className="h-[18px] w-[18px]" />
                    {!collapsed && <span className="flex-1 truncate">{label}</span>}
                    {!!n && (collapsed ? <span className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" /> : <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">{n}</span>)}
                  </NavLink>
                ))}
              </nav>
            </div>
          ))}
        </aside>
        <nav aria-label={tr('Menu')} className="card flex gap-1.5 overflow-x-auto p-1.5 md:hidden">
          {all.map(([to, icon, label, n]) => (
            <NavLink key={to} to={to} end={to === exact} className={({ isActive }) => `flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${isActive ? 'bg-brand-600 text-white' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'}`}><Ico e={icon} className="h-4 w-4" />{label}{!!n && <b className="ms-0.5 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{n}</b>}</NavLink>
          ))}
        </nav>
        <section className="min-w-0 flex-1">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={path} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}><Outlet /></motion.div>
          </AnimatePresence>
        </section>
      </div>
    </div>
  );
}
