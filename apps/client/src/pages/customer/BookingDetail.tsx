import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../store/auth';
import { api, errMsg, jod } from '../../lib/api';
import { ErrorBox, Field, Modal, Spinner, StatusBadge } from '../../components/ui';
import Photos from '../../components/Photos';
import TrackingPanel from '../../components/TrackingPanel';
import { Ico, ArrowForward } from '../../components/Icon';
import { tr } from '../../lib/tr';

const openUrl = async (path: string) => { const r = await api.get(path); const u = r.data.url ?? r.data.pdfUrl; if (u) window.open(u, '_blank'); };

export default function BookingDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [err, setErr] = useState<unknown>(null);
  const [modal, setModal] = useState<'review' | 'dispute' | 'complete' | null>(null);
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [deduction, setDeduction] = useState('0');
  const q = useQuery({ queryKey: ['booking', id], queryFn: async () => (await api.get(`/bookings/${id}`)).data, refetchInterval: 20_000 });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['booking', id] }); void qc.invalidateQueries({ queryKey: ['bookings'] }); };
  const move = useMutation({
    mutationFn: (v: { to: string; note?: string; depositDeduction?: number }) => api.post(`/bookings/${id}/status`, v),
    onSuccess: () => { setErr(null); setModal(null); refresh(); }, onError: setErr,
  });
  const act = useMutation({
    mutationFn: async (kind: 'review' | 'dispute') => kind === 'review' ? api.post(`/bookings/${id}/reviews`, { rating, comment: text || undefined }) : api.post(`/bookings/${id}/dispute`, { reason: text }),
    onSuccess: () => { setModal(null); setText(''); refresh(); }, onError: setErr,
  });
  const chat = useMutation({ mutationFn: async () => (await api.post('/conversations', { bookingId: id })).data, onSuccess: (c) => nav(`${useAuth.getState().user?.role === 'RENTAL_OWNER' ? '/owner/chat' : '/chat'}/${c.id}`) });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const b = q.data;
  const isCustomer = b.viewerRole === 'CUSTOMER';
  const isOwner = b.viewerRole === 'OWNER';
  const pb = b.priceBreakdown;
  const who = isCustomer ? 'CUSTOMER' : 'STORE';
  const next: string[] = b.nextStatuses ?? [];
  const label = (s: string) => t(`status.${s}`, { defaultValue: s });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div><h1 className="text-xl font-bold">{b.car.brand} {b.car.model} {b.car.year}</h1><p className="text-xs text-slate-500">{b.reference} · {b.store.name}{isOwner && ` · ${b.customer.fullName} ${b.customer.phone ?? ''}`}</p></div>
        <StatusBadge status={b.status} />
      </div>
      {!!err && <ErrorBox error={err} />}
      <div className="card text-sm">{new Date(b.startAt).toLocaleString()} <ArrowForward className="inline-block h-3.5 w-3.5" /> {new Date(b.endAt).toLocaleString()}{b.area && <div className="flex items-center gap-1 text-slate-500"><Ico e="📍" className="h-3.5 w-3.5" /> {b.area}</div>}</div>

      {pb && (
        <div className="card space-y-1 text-sm">
          <div className="flex justify-between"><span>{t('common.subtotal')}</span><span>{jod(pb.subtotal)}</span></div>
          {Number(pb.discountTotal) > 0 && <div className="flex justify-between text-brand-700"><span>{t('common.discount')}</span><span>-{jod(pb.discountTotal)}</span></div>}
          {Number(pb.deliveryFee) > 0 && <div className="flex justify-between"><span>{t('common.delivery')}</span><span>{jod(pb.deliveryFee)}</span></div>}
          {Number(pb.taxAmount) > 0 && <div className="flex justify-between"><span>{t('common.tax')}</span><span>{jod(pb.taxAmount)}</span></div>}
          <div className="flex justify-between font-bold"><span>{t('common.total')}</span><span>{jod(pb.total)}</span></div>
          <div className="flex justify-between text-slate-500"><span>{t('common.deposit')}</span><span>{jod(pb.depositAmount)}</span></div>
          {isOwner && <div className="flex justify-between text-slate-500"><span>{tr("Platform fee")} {pb.platformFeePercent}%</span><span>-{jod(pb.platformFeeAmount)}</span></div>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {isCustomer && b.status === 'PENDING_PAYMENT' && <Link className="btn-primary" to={`/cars/${b.car.id}/book?booking=${b.id}`}>{t('booking.payNow')}</Link>}
        {next.map((s) => (
          <button key={s} className={['CANCELLED', 'REJECTED'].includes(s) ? 'btn-danger' : 'btn-primary'} disabled={move.isPending}
            onClick={() => (s === 'COMPLETED' && isOwner ? setModal('complete') : move.mutate({ to: s }))}>{label(s)}</button>
        ))}
        {b.contract && <button className="btn-ghost" onClick={() => void openUrl(`/bookings/${id}/contract/pdf`)}>{t('booking.contractPdf')}</button>}
        {b.payments?.some((p: any) => p.status === 'SUCCEEDED' || p.status === 'CAPTURED') && <button className="btn-ghost" onClick={() => void openUrl(`/bookings/${id}/receipt`)}>{t('booking.receipt')}</button>}
        <button className="btn-ghost" onClick={() => chat.mutate()} aria-label={tr("Chat")}><Ico e="💬" className="h-4 w-4" /></button>
        {['COMPLETED'].includes(b.status) && isCustomer && <button className="btn-ghost" onClick={() => setModal('review')}>{t('booking.review')}</button>}
        {['ACTIVE', 'RETURNED', 'COMPLETED'].includes(b.status) && !b.dispute && <button className="btn-ghost" onClick={() => setModal('dispute')}>{t('booking.dispute')}</button>}
      </div>

      {['CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED', 'DISPUTED'].includes(b.status) && <Photos bookingId={b.id} phase="HANDOVER" who={who} canShoot={['CONFIRMED', 'OUT_FOR_DELIVERY'].includes(b.status) && (isCustomer || isOwner)} />}
      {['ACTIVE', 'RETURNED', 'COMPLETED', 'DISPUTED'].includes(b.status) && <Photos bookingId={b.id} phase="RETURN" who={who} canShoot={b.status === 'ACTIVE' && (isCustomer || isOwner)} />}
      {['ACTIVE', 'RETURNED', 'COMPLETED'].includes(b.status) && <TrackingPanel bookingId={b.id} sender={isCustomer} active={b.status === 'ACTIVE'} />}

      {b.dispute && <div className="card border-red-300 text-sm"><b>{tr("Dispute:")}</b> {b.dispute.reason} — {b.dispute.status}</div>}

      <div className="card">
        <h3 className="mb-2 font-semibold">{t('booking.timeline')}</h3>
        <ol className="space-y-2 border-s-2 border-brand-600 ps-4 text-sm">
          {b.statusHistory.map((h: any) => <li key={h.id}><b>{label(h.toStatus)}</b> <span className="text-xs text-slate-500">{new Date(h.createdAt).toLocaleString()}</span>{h.note && <div className="text-xs">{h.note}</div>}</li>)}
        </ol>
      </div>

      <Modal open={modal === 'review'} onClose={() => setModal(null)} title={t('booking.review')}>
        <div className="space-y-3">
          <Field label={t('booking.rating')}><select className="input" value={rating} onChange={(e) => setRating(Number(e.target.value))}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select></Field>
          <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-primary w-full" onClick={() => act.mutate('review')}>{t('common.save')}</button>
        </div>
      </Modal>
      <Modal open={modal === 'dispute'} onClose={() => setModal(null)} title={t('booking.dispute')}>
        <div className="space-y-3"><textarea className="input" rows={4} minLength={5} value={text} onChange={(e) => setText(e.target.value)} /><button className="btn-primary w-full" disabled={text.length < 5} onClick={() => act.mutate('dispute')}>{t('common.confirm')}</button></div>
      </Modal>
      <Modal open={modal === 'complete'} onClose={() => setModal(null)} title={`${t('common.deposit')} — ${jod(pb?.depositAmount)}`}>
        <div className="space-y-3">
          <Field label={tr("Deduction (JOD)")}><input className="input" type="number" min={0} max={Number(pb?.depositAmount ?? 0)} step="0.001" value={deduction} onChange={(e) => setDeduction(e.target.value)} /></Field>
          <button className="btn-primary w-full" onClick={() => move.mutate({ to: 'COMPLETED', depositDeduction: Number(deduction) })}>{t('common.confirm')}</button>
        </div>
      </Modal>
    </div>
  );
}
export { errMsg };
