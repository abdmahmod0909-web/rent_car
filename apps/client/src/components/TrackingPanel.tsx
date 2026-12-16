import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { isNative, startTracking, Fix } from '../lib/platform';
import { getSocket } from '../lib/socket';
import { MapView } from './ui';
import { Ico } from './Icon';
import { fmtDateTime } from '../lib/date';
import { trEnum } from '../lib/tr';

/** Customer side: sends GPS batches while the booking is ACTIVE. Owner/admin side: shows the trail. */
export default function TrackingPanel({ bookingId, sender, active }: { bookingId: string; sender: boolean; active: boolean }) {
  const { t } = useTranslation();
  const [on, setOn] = useState(false);
  const buf = useRef<Fix[]>([]);
  const q = useQuery({ queryKey: ['tracking', bookingId], queryFn: async () => (await api.get(`/tracking/${bookingId}`)).data, refetchInterval: 20_000 });

  useEffect(() => {
    if (!sender || !active) return;
    let stop: (() => void) | undefined; let timer: number | undefined; let dead = false;
    const flush = async () => {
      if (!buf.current.length) return;
      const batch = buf.current.splice(0, 200);
      try { await api.post(`/tracking/${bookingId}/points`, { points: batch.map((f) => ({ lat: f.lat, lng: f.lng, accuracy: f.accuracy, recordedAt: new Date(f.at).toISOString() })) }); }
      catch { buf.current.unshift(...batch); /* retry next tick; offline buffering */ }
    };
    void startTracking((f) => buf.current.push(f)).then((s) => { if (dead) s(); else { stop = s; setOn(true); } });
    const every = Math.max(10, q.data?.intervalSeconds ?? 30) * 1000;
    timer = window.setInterval(flush, every);
    return () => { dead = true; stop?.(); window.clearInterval(timer); void flush(); setOn(false); };
  }, [sender, active, bookingId, q.data?.intervalSeconds]);

  useEffect(() => {
    const s = getSocket(); const h = () => void q.refetch();
    s?.on('notification:new', h); return () => { s?.off('notification:new', h); };
  }, [q]);

  const d = q.data;
  const path: [number, number][] = (d?.trail ?? []).map((p: any) => [p.lat, p.lng]);
  const pts = d?.lastPoint ? [{ id: 'last', lat: d.lastPoint.lat, lng: d.lastPoint.lng, label: fmtDateTime(d.lastPoint.recordedAt) }] : [];
  return (
    <div className="card space-y-2">
      <h3 className="font-semibold">{t('tracking.title')} {on && <span className="badge bg-brand-100 text-brand-700">{t('tracking.active')}</span>}</h3>
      {sender && active && !isNative() && <p className="text-xs text-amber-600">{t('tracking.webLimit')}</p>}
      {d?.trackingLost && <p className="text-sm text-red-600"><Ico e="⚠" className="inline-block h-4 w-4 align-[-3px]" /> {t('tracking.lost')}</p>}
      {d?.state === 'OUTSIDE' && <p className="text-sm text-red-600"><Ico e="⚠" className="inline-block h-4 w-4 align-[-3px]" /> {t('tracking.outside')}</p>}
      {(pts.length > 0 || path.length > 1) && !sender && <MapView height={280} points={pts} path={path} />}
      {!!d?.events?.length && <ul className="text-xs text-slate-500">{d.events.slice(-5).map((e: any) => <li key={e.id}><bdi>{fmtDateTime(e.occurredAt)}</bdi> · {trEnum(e.type)}</li>)}</ul>}
    </div>
  );
}
