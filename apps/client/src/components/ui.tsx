import { ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle } from 'react-leaflet';
import L from 'leaflet';
import { errMsg } from '../lib/api';
import { AnimatePresence, motion } from 'framer-motion';
import { Inbox, X } from 'lucide-react';
import { ChevronBack, ChevronForward } from './Icon';
import { tr } from '../lib/tr';

// Leaflet's default marker icons break under bundlers; use a simple divIcon.
const pin = L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0d9488;border:3px solid #fff;box-shadow:0 0 4px #0006"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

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
export function ErrorBox({ error }: { error: unknown }) {
  return <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{errMsg(error)}</div>;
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
const COLORS: Record<string, string> = {
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', OUT_FOR_DELIVERY: 'bg-blue-100 text-blue-800', ACTIVE: 'bg-blue-100 text-blue-800', CONFIRMED: 'bg-cyan-100 text-cyan-800',
  PENDING_PAYMENT: 'bg-amber-100 text-amber-800', PENDING_APPROVAL: 'bg-amber-100 text-amber-800', CANCELLED: 'bg-slate-200 text-slate-700',
  REJECTED: 'bg-red-100 text-red-800', EXPIRED: 'bg-slate-200 text-slate-700', DISPUTED: 'bg-red-100 text-red-800', RETURNED: 'bg-indigo-100 text-indigo-800',
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <span className={`badge ${COLORS[status] ?? ''}`}>{t(`status.${status}`, { defaultValue: tr(status) })}</span>;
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
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm">
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={tr("Previous")}><ChevronBack className="h-4 w-4" /></button>
      <span>{page} / {pages}</span>
      <button className="btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={tr("Next")}><ChevronForward className="h-4 w-4" /></button>
    </div>
  );
}

/** Plain table for admin/owner lists. */
export function Table<T extends Record<string, any>>({ rows, cols }: { rows: T[]; cols: { head: string; cell: (r: T) => ReactNode }[] }) {
  if (!rows.length) return <Empty />;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
      <table className="w-full text-sm">
        <thead className="bg-slate-100 text-start dark:bg-slate-800"><tr>{cols.map((c) => <th key={c.head} className="px-3 py-2 text-start font-medium">{c.head}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id ?? i} className="border-t border-slate-200 dark:border-slate-700">{cols.map((c) => <td key={c.head} className="px-3 py-2 align-top">{c.cell(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export interface MapPoint { id: string; lat: number; lng: number; label?: string }
export function MapView({ points, path, circle, height = 320, center }: { points?: MapPoint[]; path?: [number, number][]; circle?: { lat: number; lng: number; km: number }; height?: number; center?: [number, number] }) {
  const c: [number, number] = center ?? (points?.[0] ? [points[0].lat, points[0].lng] : path?.[0] ?? [31.95, 35.91]);
  return (
    <MapContainer center={c} zoom={11} style={{ height }} className="z-0 w-full rounded-xl" scrollWheelZoom>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {points?.map((p) => <Marker key={p.id} position={[p.lat, p.lng]} icon={pin}>{p.label && <Popup>{p.label}</Popup>}</Marker>)}
      {path && path.length > 1 && <Polyline positions={path} color="#0d9488" />}
      {circle && <Circle center={[circle.lat, circle.lng]} radius={circle.km * 1000} pathOptions={{ color: '#f59e0b' }} />}
    </MapContainer>
  );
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
