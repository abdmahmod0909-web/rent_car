import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, errMsg, fils } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { ErrorBox, Field, MapView, Spinner } from '../../components/ui';
import { PriceTag } from './Browse';
import { Ico } from '../../components/Icon';

export default function CarDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const nav = useNavigate();
  const user = useAuth((s) => s.user);
  const [sp] = useSearchParams();
  const [from, setFrom] = useState(sp.get('from') ?? '');
  const [to, setTo] = useState(sp.get('to') ?? '');
  const [promo, setPromo] = useState('');
  const [img, setImg] = useState(0);
  const car = useQuery({ queryKey: ['car', id], queryFn: async () => (await api.get(`/cars/${id}`)).data });
  const ready = !!from && !!to && new Date(to) > new Date(from);
  const quote = useQuery({
    queryKey: ['quote', id, from, to, promo], enabled: ready,
    queryFn: async () => (await api.post('/pricing/quote', { carId: id, start: new Date(from).toISOString(), end: new Date(to).toISOString(), ...(promo && { promoCode: promo }) })).data,
  });
  const chat = useMutation({
    mutationFn: async () => (await api.post('/conversations', { carId: id })).data,
    onSuccess: (c) => nav(`${useAuth.getState().user?.role === 'RENTAL_OWNER' ? '/owner/chat' : '/chat'}/${c.id}`),
  });
  if (car.isLoading) return <Spinner />;
  if (car.error) return <ErrorBox error={car.error} />;
  const c = car.data;
  const p = c.pricing, d = c.discountedPricing;
  const q = quote.data?.quote;
  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-4">
        {c.images.length ? <><img src={c.images[img]?.url} className="h-72 w-full rounded-xl object-cover sm:h-96" alt="" /><div className="flex gap-2 overflow-x-auto">{c.images.map((i: any, k: number) => <img key={i.id} src={i.url} onClick={() => setImg(k)} className={`h-16 w-24 cursor-pointer rounded object-cover ${k === img ? 'ring-2 ring-brand-600' : ''}`} alt="" />)}</div></> : <div className="flex h-72 items-center justify-center rounded-xl bg-slate-200 text-slate-400 dark:bg-slate-700"><Ico e="🚗" className="h-14 w-14" /></div>}
        <h1 className="text-2xl font-bold">{c.brand} {c.model} <span className="text-base text-slate-500">{c.year}</span></h1>
        <div className="flex flex-wrap gap-2"><span className="badge">{c.transmission}</span><span className="badge">{c.fuelType}</span><span className="badge">{c.seats} {t('browse.seats')}</span><span className="badge">{c.color}</span>{c.category && <span className="badge">{c.category}</span>}</div>
        {!!c.features?.length && <section><h3 className="font-semibold">{t('car.features')}</h3><div className="mt-1 flex flex-wrap gap-2">{c.features.map((f: string) => <span key={f} className="badge">{f}</span>)}</div></section>}
        {c.mileagePolicy && <section><h3 className="font-semibold">{t('car.mileage')}</h3><p className="text-sm">{c.mileagePolicy}</p></section>}
        {c.insuranceInfo && <section><h3 className="font-semibold">{t('car.insurance')}</h3><p className="text-sm">{c.insuranceInfo}</p></section>}
        <section className="card">
          <div className="font-semibold">{c.store.name} · <Ico e="★" className="inline-block h-3 w-3 fill-amber-400 text-amber-400" /> {c.store.ratingAvg?.toFixed?.(1)} ({c.store.ratingCount})</div>
          <div className="text-sm text-slate-500">{c.store.address}, {c.store.city}</div>
          <div className="mt-2"><MapView height={200} points={[{ id: c.store.id, lat: c.store.lat, lng: c.store.lng, label: c.store.name }]} /></div>
        </section>
      </div>
      <aside className="card h-fit space-y-3 lg:sticky lg:top-20">
        <div className="space-y-1 text-sm">
          <div><PriceTag base={p?.pricePerDay} discounted={d.perDay} suffix={`/ ${t('common.day')}`} /></div>
          {p?.pricePerWeek != null && <div><PriceTag base={p.pricePerWeek} discounted={d.perWeek} suffix={`/ ${t('common.week')}`} /></div>}
          {p?.pricePerMonth != null && <div><PriceTag base={p.pricePerMonth} discounted={d.perMonth} suffix={`/ ${t('common.month')}`} /></div>}
          {c.depositAmount != null && <div className="text-slate-500">{t('common.deposit')}: {Number(c.depositAmount).toFixed(3)} JOD</div>}
        </div>
        <Field label={t('common.from')}><input className="input" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('common.to')}><input className="input" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label={t('car.promo')}><input className="input" value={promo} onChange={(e) => setPromo(e.target.value.trim())} /></Field>
        {!!quote.error && <p className="text-sm text-red-600">{errMsg(quote.error)}</p>}
        {quote.data && !quote.data.available && <p className="text-sm text-red-600">{t('car.unavailable')}</p>}
        {q && (
          <dl className="space-y-1 border-t pt-3 text-sm dark:border-slate-700">
            {q.lines.map((l: any, i: number) => <div key={i} className="flex justify-between"><dt>{l.count} × {t(`common.${l.unit.toLowerCase()}`)}</dt><dd>{fils(l.amount)}</dd></div>)}
            {q.discountTotal > 0 && <div className="flex justify-between text-brand-700"><dt>{t('common.discount')}</dt><dd>-{fils(q.discountTotal)}</dd></div>}
            {q.taxAmount > 0 && <div className="flex justify-between"><dt>{t('common.tax')} {q.taxPercent}%</dt><dd>{fils(q.taxAmount)}</dd></div>}
            <div className="flex justify-between text-base font-bold"><dt>{t('common.total')}</dt><dd>{fils(q.total)}</dd></div>
            <div className="flex justify-between text-slate-500"><dt>{t('common.deposit')}</dt><dd>{fils(q.deposit)}</dd></div>
          </dl>
        )}
        {user?.role === 'CUSTOMER' || !user ? (
          <>
            <Link className={`btn-primary w-full ${quote.data?.available === false ? 'pointer-events-none opacity-50' : ''}`} to={user ? `/cars/${id}/book?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&promo=${encodeURIComponent(promo)}` : '/login'}>{t('car.book')}</Link>
            {user && <button className="btn-ghost w-full" onClick={() => chat.mutate()} disabled={chat.isPending}>{t('car.chat')}</button>}
          </>
        ) : null}
      </aside>
    </div>
  );
}
