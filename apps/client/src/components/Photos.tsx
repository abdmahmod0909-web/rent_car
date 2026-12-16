import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, errMsg } from '../lib/api';
import { captureLivePhoto, currentPosition, isNative } from '../lib/platform';
import { ErrorBox } from './ui';
import { Ico } from './Icon';
import { tr, trEnum } from '../lib/tr';

const ANGLES = ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'INTERIOR'] as const;

/** Live-camera-only condition photos for a booking phase. Shows both parties' photos side by side. */
export default function Photos({ bookingId, phase, canShoot, who }: { bookingId: string; phase: 'HANDOVER' | 'RETURN'; canShoot: boolean; who: 'CUSTOMER' | 'STORE' }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const video = useRef<HTMLVideoElement>(null);
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const q = useQuery({ queryKey: ['photos', bookingId], queryFn: async () => (await api.get(`/bookings/${bookingId}/photos`)).data });

  useEffect(() => {
    if (!cam || isNative()) return;
    let stream: MediaStream | undefined;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((s) => { stream = s; if (video.current) { video.current.srcObject = s; void video.current.play(); } }).catch(setErr);
    return () => stream?.getTracks().forEach((x) => x.stop());
  }, [cam]);

  const shoot = useMutation({
    mutationFn: async (angle: string) => {
      const { token } = (await api.get(`/bookings/${bookingId}/photos/capture-token`)).data;
      const blob = await captureLivePhoto(video.current);
      const capturedAt = new Date().toISOString();
      let geo: { lat?: number; lng?: number } = {};
      try { const p = await currentPosition(); geo = { lat: p.lat, lng: p.lng }; } catch { /* GPS optional */ }
      const fd = new FormData();
      fd.append('file', blob, 'photo.jpg'); fd.append('angle', angle); fd.append('phase', phase); fd.append('captureToken', token); fd.append('capturedAt', capturedAt);
      if (geo.lat != null) { fd.append('lat', String(geo.lat)); fd.append('lng', String(geo.lng)); }
      await api.post(`/bookings/${bookingId}/photos`, fd);
    },
    onSuccess: () => { setErr(null); void qc.invalidateQueries({ queryKey: ['photos', bookingId] }); },
    onError: setErr,
  });
  const mine = q.data?.photos?.[phase]?.[who] ?? {};
  const other = q.data?.photos?.[phase]?.[who === 'CUSTOMER' ? 'STORE' : 'CUSTOMER'] ?? {};
  return (
    <div className="card space-y-3">
      <h3 className="font-semibold">{t('photos.title')} — {phase === 'HANDOVER' ? t('photos.before') : t('photos.after')}</h3>
      {!!err && <ErrorBox error={err} />}
      {canShoot && <>
        <p className="text-xs text-slate-500">{t('photos.liveOnly')}</p>
        {!isNative() && (cam ? <video ref={video} playsInline muted className="w-full rounded-lg bg-black" /> : <button className="btn-ghost" onClick={() => setCam(true)} aria-label={tr("Camera")}><Ico e="📷" className="h-4 w-4" /></button>)}
      </>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {ANGLES.map((a) => (
          <div key={a} className="space-y-1 text-center text-xs">
            <div className="font-medium">{trEnum(a)}</div>
            {mine[a] ? <a href={mine[a].url} target="_blank" rel="noreferrer"><img src={mine[a].url} className="h-20 w-full rounded object-cover" alt={trEnum(a)} /></a> : <div className="flex h-20 items-center justify-center rounded bg-slate-200 dark:bg-slate-700">—</div>}
            {other[a] && <a href={other[a].url} target="_blank" rel="noreferrer"><img src={other[a].url} className="h-20 w-full rounded object-cover ring-2 ring-amber-400" alt={trEnum(a)} /></a>}
            {canShoot && (!mine[a]) && <button className="btn-primary w-full px-1 py-1 text-xs" disabled={shoot.isPending || (!isNative() && !cam)} onClick={() => shoot.mutate(a)}>{t('photos.take')}</button>}
          </div>
        ))}
      </div>
      {q.data?.complete && <p className="text-xs text-brand-700">{(phase === 'HANDOVER' ? q.data.complete.handoverCustomer && q.data.complete.handoverStore : q.data.complete.returnCustomer && q.data.complete.returnStore) ? <span className="inline-flex items-center gap-1"><Ico e="✓" className="h-3.5 w-3.5" /> {t('photos.done')}</span> : ''}</p>}
    </div>
  );
}
export { errMsg };
