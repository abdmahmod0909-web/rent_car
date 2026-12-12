import { ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle } from 'react-leaflet';
import L from 'leaflet';
import { errMsg } from '../lib/api';

// Leaflet's default marker icons break under bundlers; use a simple divIcon.
const pin = L.divIcon({ className: '', html: '<div style="width:18px;height:18px;border-radius:50%;background:#0d9488;border:3px solid #fff;box-shadow:0 0 4px #0006"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

export function Spinner() {
  const { t } = useTranslation();
  return <div className="p-8 text-center text-sm text-slate-500">{t('common.loading')}</div>;
}
export function ErrorBox({ error }: { error: unknown }) {
  return <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{errMsg(error)}</div>;
}
export function Empty() {
  const { t } = useTranslation();
  return <div className="p-8 text-center text-sm text-slate-500">{t('common.empty')}</div>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}
const COLORS: Record<string, string> = {
  COMPLETED: 'bg-green-100 text-green-800', OUT_FOR_DELIVERY: 'bg-blue-100 text-blue-800', ACTIVE: 'bg-blue-100 text-blue-800', CONFIRMED: 'bg-teal-100 text-teal-800',
  PENDING_PAYMENT: 'bg-amber-100 text-amber-800', PENDING_APPROVAL: 'bg-amber-100 text-amber-800', CANCELLED: 'bg-slate-200 text-slate-700',
  REJECTED: 'bg-red-100 text-red-800', EXPIRED: 'bg-slate-200 text-slate-700', DISPUTED: 'bg-red-100 text-red-800', RETURNED: 'bg-indigo-100 text-indigo-800',
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <span className={`badge ${COLORS[status] ?? ''}`}>{t(`status.${status}`, { defaultValue: status })}</span>;
}
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 dark:bg-slate-800 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-semibold">{title}</h3><button className="text-xl" onClick={onClose} aria-label="close">×</button></div>
        {children}
      </div>
    </div>
  );
}
export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm">
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
      <span>{page} / {pages}</span>
      <button className="btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>›</button>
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
