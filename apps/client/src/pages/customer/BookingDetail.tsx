import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../store/auth';
import { api, errMsg, jod } from '../../lib/api';
import { FileText, MapPin, MessageSquare, Receipt, Star } from 'lucide-react';
import { ErrorBox, Field, FormSection, Modal, Notice, Skeleton, StatusBadge } from '../../components/ui';
import Photos from '../../components/Photos';
import TrackingPanel from '../../components/TrackingPanel';
import { ArrowForward, ChevronBack } from '../../components/Icon';
import { fmtDateTime } from '../../lib/date';
import { tr, trEnum, trStatus } from '../../lib/tr';

const openUrl = async (path: string) => { const r = await api.get(path); const u = r.data.url ?? r.data.pdfUrl; if (u) window.open(u, '_blank'); };

const Row = ({ l, v, className = '' }: { l: string; v: string; className?: string }) => <div className={`flex justify-between gap-3 ${className}`}><span>{l}</span><bdi className="tabular-nums">{v}</bdi></div>;
/** History notes written by the API are English; localize the fixed ones and leave free text alone. */
const note = (n: string) => { const m = /^Paid by (\w+)$/.exec(n); return m ? tr('Paid by {{method}}', { method: trEnum(m[1]!) }) : tr(n); };

export default function BookingDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [err, setErr] = useState<unknown>(null);
  const [modal, setModal] = useState<'review' | 'dispute' | 'complete' | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [deduction, setDeduction] = useState('0');
  const q = useQuery({ queryKey: ['booking', id], queryFn: async () => (await api.get(`/bookings/${id}`)).data, refetchInterval: 20_000 });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['booking', id] }); void qc.invalidateQueries({ queryKey: ['bookings'] }); };
  const move = useMutation({
    mutationFn: (v: { to: string; note?: string; depositDeduction?: number }) => api.post(`/bookings/${id}/status`, v),
    onSuccess: () => { setErr(null); setModal(null); refresh(); }, onError: setErr, onSettled: () => setStopping(null),
  });
  const act = useMutation({
    mutationFn: async (kind: 'review' | 'dispute') => kind === 'review' ? api.post(`/bookings/${id}/reviews`, { rating, comment: text || undefined }) : api.post(`/bookings/${id}/dispute`, { reason: text }),
    onSuccess: () => { setModal(null); setText(''); refresh(); }, onError: setErr,
  });
  const chat = useMutation({ mutationFn: async () => (await api.post('/conversations', { bookingId: id })).data, onSuccess: (c) => nav(`${useAuth.getState().user?.role === 'RENTAL_OWNER' ? '/owner/chat' : '/chat'}/${c.id}`) });
  if (q.isLoading) return <div className="mx-auto max-w-4xl space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (q.error) return <ErrorBox error={q.error} />;
  const b = q.data;
  const isCustomer = b.viewerRole === 'CUSTOMER';
  const isOwner = b.viewerRole === 'OWNER';
  const pb = b.priceBreakdown;
  const who = isCustomer ? 'CUSTOMER' : 'STORE';
  const next: string[] = b.nextStatuses ?? [];
  const stops = (x: string) => ['CANCELLED', 'REJECTED'].includes(x);
  // Buttons say what they do, not the status they lead to.
  const ACTION: Record<string, string> = { CONFIRMED: tr('Approve booking'), REJECTED: tr('Reject booking'), CANCELLED: t('booking.cancel'), OUT_FOR_DELIVERY: tr('Send out for delivery'), ACTIVE: tr('Start rental'), RETURNED: tr('Mark as returned'), COMPLETED: tr('Complete rental') };
  const go = (x: string) => (x === 'COMPLETED' && isOwner && Number(pb?.depositAmount) > 0 ? setModal('complete') : stops(x) ? setStopping(x) : move.mutate({ to: x }));
  const paid = b.payments?.some((p: any) => p.status === 'SUCCEEDED' || p.status === 'CAPTURED');

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to={isOwner ? '/owner/orders' : '/bookings'} className={`inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 ${isCustomer || isOwner ? '' : 'hidden'}`}><ChevronBack className="h-4 w-4" />{isOwner ? t('nav.orders') : t('nav.bookings')}</Link>
      <header className="card space-y-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><h1 className="text-2xl font-bold"><bdi>{b.car.brand} {b.car.model} {b.car.year}</bdi></h1><p className="mt-0.5 text-sm text-zinc-500"><bdi>{b.reference}</bdi> · <bdi>{b.store.name}</bdi></p>{isOwner && <p className="mt-1 text-sm"><bdi>{b.customer.fullName}</bdi>{b.customer.phone && <> · <a className="text-brand-600 hover:underline" href={`tel:${b.customer.phone}`}><bdi>{b.customer.phone}</bdi></a></>}</p>}</div>
          <StatusBadge status={b.status} />
        </div>
        <div className="flex items-center gap-3 rounded-lg bg-zinc-50 p-4 text-sm dark:bg-zinc-950/60 sm:gap-6">
          <div className="min-w-0 flex-1"><div className="text-xs text-zinc-500">{tr('Pickup')}</div><div className="font-medium"><bdi>{fmtDateTime(b.startAt)}</bdi></div></div>
          <ArrowForward className="h-4 w-4 shrink-0 text-zinc-400" />
          <div className="min-w-0 flex-1"><div className="text-xs text-zinc-500">{tr('Return')}</div><div className="font-medium"><bdi>{fmtDateTime(b.endAt)}</bdi></div></div>
        </div>
        {b.area && <p className="flex items-center gap-1.5 text-sm text-zinc-500"><MapPin className="h-4 w-4 shrink-0" /><bdi>{b.area}</bdi></p>}
        {!!err && <ErrorBox error={err} />}
        <div className="flex flex-wrap gap-2">
          {isCustomer && b.status === 'PENDING_PAYMENT' && <Link className="btn-primary" to={`/cars/${b.car.id}/book?booking=${b.id}`}>{t('booking.sendRequest')}</Link>}
          {next.filter((x) => !stops(x)).map((x) => <button key={x} className="btn-primary" disabled={move.isPending} onClick={() => go(x)}>{ACTION[x] ?? trStatus(x)}</button>)}
          <button className="btn-ghost" disabled={chat.isPending} onClick={() => chat.mutate()}><MessageSquare className="h-4 w-4" />{tr('Chat')}</button>
          {b.contract && <button className="btn-ghost" onClick={() => void openUrl(`/bookings/${id}/contract/pdf`).catch(setErr)}><FileText className="h-4 w-4" />{t('booking.contractPdf')}</button>}
          {paid && <button className="btn-ghost" onClick={() => void openUrl(`/bookings/${id}/receipt`).catch(setErr)}><Receipt className="h-4 w-4" />{t('booking.receipt')}</button>}
          {b.status === 'COMPLETED' && isCustomer && <button className="btn-ghost" onClick={() => setModal('review')}><Star className="h-4 w-4" />{t('booking.review')}</button>}
          {['ACTIVE', 'RETURNED', 'COMPLETED'].includes(b.status) && !b.dispute && <button className="btn-ghost" onClick={() => setModal('dispute')}>{t('booking.dispute')}</button>}
          {next.filter(stops).map((x) => <button key={x} className="btn-ghost !text-red-600 dark:!text-red-400" disabled={move.isPending} onClick={() => go(x)}>{ACTION[x]}</button>)}
        </div>
      </header>

      {b.dispute && <Notice tone="error"><b>{tr('Dispute:')}</b> {b.dispute.reason} · {trStatus(b.dispute.status)}</Notice>}
      {['CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED', 'DISPUTED'].includes(b.status) && <Photos bookingId={b.id} phase="HANDOVER" who={who} canShoot={['CONFIRMED', 'OUT_FOR_DELIVERY'].includes(b.status) && (isCustomer || isOwner)} />}
      {['ACTIVE', 'RETURNED', 'COMPLETED', 'DISPUTED'].includes(b.status) && <Photos bookingId={b.id} phase="RETURN" who={who} canShoot={b.status === 'ACTIVE' && (isCustomer || isOwner)} />}
      {['ACTIVE', 'RETURNED', 'COMPLETED'].includes(b.status) && <TrackingPanel bookingId={b.id} sender={isCustomer} active={b.status === 'ACTIVE'} />}

      <div className="grid items-start gap-5 md:grid-cols-2">
        {pb && <FormSection title={tr('Price details')}>
          <div className="space-y-2 text-sm">
            <Row l={t('common.subtotal')} v={jod(pb.subtotal)} />
            {Number(pb.discountTotal) > 0 && <Row l={t('common.discount')} v={`-${jod(pb.discountTotal)}`} className="text-emerald-700 dark:text-emerald-400" />}
            {Number(pb.deliveryFee) > 0 && <Row l={t('common.delivery')} v={jod(pb.deliveryFee)} />}
            {Number(pb.taxAmount) > 0 && <Row l={t('common.tax')} v={jod(pb.taxAmount)} />}
            <Row l={t('common.total')} v={jod(pb.total)} className="border-t border-zinc-100 pt-2 text-base font-bold dark:border-zinc-800" />
            {Number(pb.depositAmount) > 0 && <>
              <Row l={t('common.deposit')} v={jod(pb.depositAmount)} className="text-zinc-500" />
              <Row l={isOwner ? tr('Total to collect from the customer') : tr('Total to pay the store')} v={jod(Number(pb.total) + Number(pb.depositAmount))} className="border-t border-zinc-100 pt-2 font-bold dark:border-zinc-800" />
            </>}
            {!isOwner && b.paymentMethod === 'CASH_ON_PICKUP' && <p className="text-xs text-zinc-500">{t('booking.payStoreHelp')}</p>}
            {isOwner && <Row l={`${tr('Platform fee')} ${pb.platformFeePercent}%`} v={`-${jod(pb.platformFeeAmount)}`} className="text-zinc-500" />}
          </div>
        </FormSection>}
        <FormSection title={t('booking.timeline')}>
          <ol className="text-sm">
            {b.statusHistory.map((h: any, i: number) => (
              <li key={h.id} className="relative ps-6 pb-5 last:pb-0">
                {i < b.statusHistory.length - 1 && <span aria-hidden className="absolute bottom-0 start-[4.5px] top-3 w-px bg-zinc-200 dark:bg-zinc-700" />}
                <span aria-hidden className={`absolute start-0 top-1.5 h-2.5 w-2.5 rounded-full ${i === b.statusHistory.length - 1 ? 'bg-brand-600 ring-4 ring-brand-500/20' : 'bg-zinc-300 dark:bg-zinc-600'}`} />
                <div className="font-medium">{trStatus(h.to)}</div>
                <div className="text-xs text-zinc-500"><bdi>{fmtDateTime(h.createdAt)}</bdi></div>
                {h.note && <div dir="auto" className="mt-0.5 text-start text-xs text-zinc-600 dark:text-zinc-400">{note(h.note)}</div>}
              </li>
            ))}
          </ol>
        </FormSection>
      </div>

      <Modal open={!!stopping} onClose={() => setStopping(null)} title={stopping ? ACTION[stopping]! : ''}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{tr('This cannot be undone.')}</p>
        <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setStopping(null)}>{t('common.back')}</button><button className="btn-danger" disabled={move.isPending} onClick={() => move.mutate({ to: stopping! })}>{stopping && ACTION[stopping]}</button></div>
      </Modal>
      <Modal open={modal === 'review'} onClose={() => setModal(null)} title={t('booking.review')}>
        <div className="space-y-3">
          <Field label={t('booking.rating')}><select className="input" value={rating} onChange={(e) => setRating(Number(e.target.value))}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}</select></Field>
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
