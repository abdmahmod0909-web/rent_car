import { NavLink, Outlet } from 'react-router-dom';

export interface NavGroup { title: string; items: [to: string, icon: string, label: string, badge?: number][] }

/** Marketplace-style shell: a sticky sidebar card (tab bar on phones) next to the page content, inside the app's standard container. */
export default function SidebarLayout({ groups, exact, header }: { groups: NavGroup[]; exact: string; header?: React.ReactNode }) {
  const link = ({ isActive }: { isActive: boolean }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${isActive ? 'bg-gradient-to-r from-brand-600 to-brand-500 font-semibold text-white shadow-md shadow-brand-600/30' : 'text-slate-600 hover:bg-brand-50 dark:text-slate-300 dark:hover:bg-slate-800'}`;
  const all = groups.flatMap((g) => g.items);
  return (
    <div className="container-x py-5">
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        <aside className="card hidden w-64 shrink-0 p-4 md:sticky md:top-20 md:block md:max-h-[calc(100vh-6rem)] md:overflow-y-auto">
          {header}
          {groups.map((g) => (
            <div key={g.title} className="mb-4 last:mb-0">
              <div className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{g.title}</div>
              <nav className="space-y-1">
                {g.items.map(([to, icon, label, n]) => (
                  <NavLink key={to} to={to} end={to === exact} className={link}>
                    <span className="text-base">{icon}</span><span className="flex-1">{label}</span>
                    {!!n && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{n}</span>}
                  </NavLink>
                ))}
              </nav>
            </div>
          ))}
        </aside>
        <nav className="card flex gap-2 overflow-x-auto p-2 md:hidden">
          {all.map(([to, icon, label, n]) => (
            <NavLink key={to} to={to} end={to === exact} className={({ isActive }) => `flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs ${isActive ? 'bg-brand-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{icon} {label}{!!n && <b className="ms-1 rounded-full bg-red-500 px-1.5 text-white">{n}</b>}</NavLink>
          ))}
        </nav>
        <section className="min-w-0 flex-1"><Outlet /></section>
      </div>
    </div>
  );
}
