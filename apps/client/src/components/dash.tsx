import { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Ico } from './Icon';
import { tr } from '../lib/tr';

/** Chart palette: one accent + restrained supporting hues (validated for light & dark surfaces). */
export const CHART = ['#2563eb', '#06b6d4', '#f59e0b', '#ef4444', '#8b5cf6', '#10b981', '#64748b'];
export const axisProps = { fontSize: 11, tickLine: false, axisLine: false, stroke: '#a1a1aa' } as const;
export const gridProps = { strokeDasharray: '3 4', stroke: '#a1a1aa33', vertical: false } as const;

/** Tooltip card shared by all charts. */
export function ChartTooltip({ active, payload, label, fmt }: { active?: boolean; payload?: any[]; label?: string; fmt?: (v: number, name: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div dir="ltr" className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-pop dark:border-zinc-700 dark:bg-zinc-900">
      {label && <div className="mb-1 font-medium text-zinc-500">{label}</div>}
      {payload.map((p) => <div key={p.dataKey ?? p.name} className="flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} /><span className="text-zinc-500">{p.name}</span><b className="ms-auto ps-3">{fmt ? fmt(p.value, p.name) : p.value}</b></div>)}
    </div>
  );
}

/** Change pill: green up / red down. `value` is a ratio (0.12 = +12%). */
export function Trend({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  if (value == null) return null;
  const up = value >= 0; const I = up ? TrendingUp : TrendingDown;
  return <span dir="ltr" className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${up ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/10 text-red-600 dark:text-red-400'} ${className}`}><I className="h-3 w-3" />{Math.abs(value * 100).toFixed(0)}%</span>;
}

/** Statistic card: icon chip, label, large tabular value, optional trend pill + caption. */
export function Kpi({ icon, label, value, sub, subClass = '', trend }: { icon: string; label: string; value: string | number; sub?: ReactNode; subClass?: string; trend?: number | null }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="card card-hover flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-600/10 text-brand-600 dark:bg-brand-500/15"><Ico e={icon} className="h-[18px] w-[18px]" /></span>
        <Trend value={trend} />
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs font-medium text-zinc-500">{tr(label)}</div>
        <div className="mt-0.5 break-words text-xl font-semibold tabular-nums tracking-tight sm:text-2xl"><bdi>{value}</bdi></div>
        {sub ? <div className={`mt-1 truncate text-[11px] ${subClass || 'text-zinc-500'}`}>{sub}</div> : null}
      </div>
    </motion.div>
  );
}

/** Dashboard section: title row with optional inline-end action, then content. */
export function Section({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card space-y-4 ${className}`}>
      <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">{title}</h3>{action}</div>
      {children}
    </section>
  );
}

/** Horizontal progress bar (utilization, top cars). */
export function Bar({ value, className = '' }: { value: number; className?: string }) {
  return <div className={`h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800 ${className}`}><motion.div className="h-full rounded-full bg-brand-600" initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} transition={{ duration: 0.7, ease: 'easeOut' }} /></div>;
}

/** Two-letter avatar for people/cars lists. */
export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  const init = (name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 ${className}`}>{init}</span>;
}
