import { ComponentProps, lazy, ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errMsg } from '../lib/api';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Inbox, MoreHorizontal, Search, X, ArrowUp, ArrowDown, ChevronsUpDown, AlertCircle } from 'lucide-react';
import { ChevronBack, ChevronForward } from './Icon';
import { tr, trEnum } from '../lib/tr';

/** Loading state: skeleton lines instead of bare text. */
export function Spinner() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('common.loading')} className="space-y-3 p-6">
      <div className="skeleton h-5 w-1/3" /><div className="skeleton h-4 w-full" /><div className="skeleton h-4 w-5/6" /><div className="skeleton h-4 w-2/3" />
    </div>
  );
}
export function Skeleton({ className = '' }: { className?: string }) { return <div className={`skeleton ${className}`} />; }

/** Consistent page title row (title, optional description, optional actions at the inline end). */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>{description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}</div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
/** Scrolls itself into view: in long forms the message is far from the save button. */
export function ErrorBox({ error }: { error: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, [error]);
  return <div ref={ref} role="alert" className="scroll-mt-24 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span className="whitespace-pre-line">{errMsg(error)}</span></div>;
}
export function Empty({ title, hint, action }: { title?: ReactNode; hint?: ReactNode; action?: ReactNode } = {}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-400 dark:bg-zinc-800"><Inbox className="h-5 w-5" /></span>
      <div className="text-sm font-medium">{title ?? t('common.empty')}</div>
      {hint && <div className="max-w-xs text-xs text-zinc-500">{hint}</div>}
      {action}
    </div>
  );
}
export const EmptyState = Empty;
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}
const TONE = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-400/20',
  cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-600/20 dark:bg-cyan-500/10 dark:text-cyan-300 dark:ring-cyan-400/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-400/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-400/20',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-400/20',
  zinc: 'bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-600/30',
};
const STATUS_TONE: Record<string, keyof typeof TONE> = {
  COMPLETED: 'green', SUCCEEDED: 'green', CAPTURED: 'green', APPROVED: 'green', RESOLVED: 'green', ACCEPTED: 'green', VERIFIED: 'green',
  AVAILABLE: 'green', MAINTENANCE: 'amber', RENTED: 'blue', OUT_FOR_DELIVERY: 'blue', ACTIVE: 'blue', CONFIRMED: 'cyan', RETURNED: 'indigo',
  PENDING_PAYMENT: 'amber', PENDING_APPROVAL: 'amber', PENDING: 'amber', PENDING_VERIFICATION: 'amber', AUTHORIZED: 'blue', REFUNDED: 'indigo', PARTIALLY_REFUNDED: 'indigo', OPEN: 'amber', SUSPENDED: 'amber',
  REJECTED: 'red', DISPUTED: 'red', BLOCKED: 'red', FAILED: 'red', DECLINED: 'red',
  CANCELLED: 'zinc', EXPIRED: 'zinc',
};
/** Status pill with a leading dot; color keyed by status, readable in light and dark. */
export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const tone = TONE[STATUS_TONE[status] ?? 'zinc'];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{t(`status.${status}`, { defaultValue: trEnum(status) })}</span>;
}

/** Titled settings/form section: heading + helper text on top, fields below. */
export function FormSection({ title, hint, icon, children, className = '' }: { title: ReactNode; hint?: ReactNode; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-0 ${className}`}>
      <header className="flex items-start gap-3 border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
        {icon && <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-500">{icon}</span>}
        <div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2>{hint && <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>}</div>
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

/** Inline success/saved confirmation (announced to screen readers). */
export function Notice({ tone = 'success', children }: { tone?: 'success' | 'warn' | 'error'; children: ReactNode }) {
  const c = tone === 'success' ? TONE.green : tone === 'warn' ? TONE.amber : TONE.red;
  return <div role="status" className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1 ring-inset ${c}`}>{tone === 'success' ? <Check className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}<span>{children}</span></div>;
}

/** Field with inline validation message. */
export function FieldError({ children }: { children?: ReactNode }) {
  return children ? <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{children}</p> : null;
}

/** Search input with a leading icon (logical padding, so it flips in RTL). */
export function SearchInput({ value, onChange, placeholder, className = '' }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
      <input type="search" className="input ps-9" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Horizontal step indicator (numbered, check when done). Works in RTL via flex order. */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="progress">
      {steps.map((l, i) => {
        const done = i < current; const on = i === current;
        return (
          <li key={l} className="flex flex-1 items-center gap-2" aria-current={on ? 'step' : undefined}>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${done ? 'bg-brand-600 text-white' : on ? 'bg-brand-600 text-white ring-4 ring-brand-500/20' : 'bg-zinc-200 text-zinc-500 dark:bg-zinc-800'}`}>{done ? <Check className="h-3.5 w-3.5" /> : <bdi>{i + 1}</bdi>}</span>
            <span className={`hidden truncate text-sm sm:block ${on ? 'font-semibold' : 'text-zinc-500'}`}>{l}</span>
            {i < steps.length - 1 && <span aria-hidden className={`h-px flex-1 ${done ? 'bg-brand-600' : 'bg-zinc-200 dark:bg-zinc-800'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Row action menu (kebab). Closes on outside click / Escape; items are plain buttons. */
export function RowMenu({ items }: { items: { label: string; onClick: () => void; tone?: 'danger' | 'default' }[] }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const open = !!at; const setOpen = (_: false) => setAt(null);
  const ref = useRef<HTMLDivElement>(null);
  // Fixed position: the table scrolls horizontally, so an absolute menu would be clipped by it.
  const show = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect(); const h = items.length * 34 + 10;
    setAt({ x: Math.min(Math.max(8, document.documentElement.dir === 'rtl' ? r.left : r.right - 176), window.innerWidth - 184), y: r.bottom + h > window.innerHeight ? r.top - h - 4 : r.bottom + 4 });
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const shut = () => setOpen(false);
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc); window.addEventListener('scroll', shut, true);
    return () => { window.removeEventListener('scroll', shut, true); document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!items.length) return null;
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={tr('Actions')} className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={(e) => (open ? setOpen(false) : show(e))}><MoreHorizontal className="h-4 w-4" /></button>
      {at && (
        <div role="menu" style={{ left: at.x, top: at.y, width: 176 }} className="fixed z-40 overflow-hidden rounded-lg border border-zinc-200 bg-white p-1 shadow-pop dark:border-zinc-800 dark:bg-zinc-900">
          {items.map((it) => <button key={it.label} role="menuitem" type="button" className={`block w-full rounded-md px-3 py-1.5 text-start text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${it.tone === 'danger' ? 'text-red-600 dark:text-red-400' : ''}`} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>)}
        </div>
      )}
    </div>
  );
}
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center" onClick={onClose}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <motion.div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-zinc-200 bg-white p-5 shadow-pop dark:border-zinc-800 dark:bg-zinc-900 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
            <div className="mb-4 flex items-center justify-between gap-3"><h3 className="text-lg font-semibold">{title}</h3><button className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={onClose} aria-label={tr("close")}><X className="h-4 w-4" /></button></div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1; const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="pagination" className="mt-4 flex items-center justify-between gap-3 text-sm">
      <span className="text-xs text-zinc-500"><bdi>{from}–{to}</bdi> / <bdi>{total}</bdi></span>
      <div className="flex items-center gap-2">
        <button className="btn-ghost h-9 w-9 px-0" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={tr('Previous')}><ChevronBack className="h-4 w-4" /></button>
        <span className="min-w-[4rem] text-center text-xs text-zinc-600 dark:text-zinc-400"><bdi>{page} / {pages}</bdi></span>
        <button className="btn-ghost h-9 w-9 px-0" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={tr('Next')}><ChevronForward className="h-4 w-4" /></button>
      </div>
    </nav>
  );
}

/** Data table: sticky header, hover rows, optional per-column sort (client-side, on the current page), skeleton + empty states. */
export function Table<T extends Record<string, any>>({ rows, cols, loading }: { rows: T[]; cols: { head: string; cell: (r: T) => ReactNode; sort?: (r: T) => string | number; align?: 'end' }[]; loading?: boolean }) {
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  if (loading) return <div className="card space-y-3 p-4">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-9 w-full" />)}</div>;
  if (!rows.length) return <div className="card p-0"><Empty /></div>;
  const sc = sort ? cols[sort.i] : undefined;
  const data = sc?.sort ? [...rows].sort((a, b) => { const x = sc.sort!(a), y = sc.sort!(b); return (x < y ? -1 : x > y ? 1 : 0) * sort!.dir; }) : rows;
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-card dark:border-zinc-800 dark:bg-zinc-900">
      <table className="w-full min-w-[40rem] text-sm">
        <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-950/60"><tr>{cols.map((c, i) => {
          const active = sort?.i === i;
          return (
            <th key={c.head + i} scope="col" aria-sort={active ? (sort!.dir === 1 ? 'ascending' : 'descending') : undefined} className="whitespace-nowrap px-4 py-2.5 text-start font-medium">
              {c.sort ? <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-zinc-900 dark:hover:text-zinc-100" onClick={() => setSort(active && sort!.dir === -1 ? null : { i, dir: active ? -1 : 1 })}>{c.head}{active ? (sort!.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ChevronsUpDown className="h-3 w-3 opacity-50" />}</button> : c.head}
            </th>
          );
        })}</tr></thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">{data.map((r, i) => <tr key={r.id ?? i} className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40">{cols.map((c, j) => <td key={c.head + j} className="px-4 py-3 align-middle">{c.cell(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export interface MapPoint { id: string; lat: number; lng: number; label?: string }
const LazyMap = lazy(() => import('./MapView'));
/** Leaflet map, loaded only when a page actually shows one. */
export function MapView(props: ComponentProps<typeof LazyMap>) {
  return <Suspense fallback={<div className="skeleton w-full rounded-xl" style={{ height: props.height ?? 320 }} />}><LazyMap {...props} /></Suspense>;
}

/** Drawn signature → PNG data URL. */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [dirty, setDirty] = useState(false);
  const { t } = useTranslation();
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext('2d')!;
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.strokeStyle = '#0f172a';
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (ref.current!.width / r.width), (e.clientY - r.top) * (ref.current!.height / r.height)] as const; };
  return (
    <div>
      <canvas ref={ref} width={600} height={180} className="w-full touch-none rounded-lg border border-slate-300 bg-white"
        onPointerDown={(e) => { drawing.current = true; const ctx = ref.current!.getContext('2d')!; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); ref.current!.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drawing.current) return; const ctx = ref.current!.getContext('2d')!; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); setDirty(true); }}
        onPointerUp={() => { drawing.current = false; if (dirty || true) onChange(ref.current!.toDataURL('image/png')); }} />
      <button type="button" className="btn-ghost mt-2" onClick={() => { const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setDirty(false); onChange(null); }}>{t('booking.clear')}</button>
    </div>
  );
}
