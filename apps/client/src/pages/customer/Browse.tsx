import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, jod } from '../../lib/api';
import { Empty, ErrorBox, MapView, Pager, Spinner } from '../../components/ui';
import { Ico } from '../../components/Icon';
import { tr } from '../../lib/tr';

export default function Browse() {
  const { t } = useTranslation();
  const [sp] = useSearchParams();
  const [f, setF] = useState({ city: sp.get('city') ?? '', from: sp.get('from') ?? '', to: sp.get('to') ?? '', brand: '', transmission: '', fuelType: '', seats: '', delivery: false, sort: 'newest', page: 1 });
  const [view, setView] = useState<'list' | 'map'>('list');
  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== false).map(([k, v]) => [k, v === true ? 'true' : v]));
  if (f.from) params.from = new Date(f.from).toISOString();
  if (f.to) params.to = new Date(f.to).toISOString();
  const q = useQuery({ queryKey: ['cars', params], queryFn: async () => (await api.get('/cars', { params: { ...params, pageSize: 12 } })).data });
  const set = (k: string, v: any) => setF({ ...f, [k]: v, page: 1 });
  return (
    <div className="space-y-4">
      <section className="hero relative overflow-hidden rounded-3xl p-6 text-white sm:p-10">
        <div className="hero-glow absolute inset-0" />
        <div className="relative max-w-xl space-y-3">
          <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-semibold"><Ico e="🚗" className="h-3.5 w-3.5" /> {t('app')}</span>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{t('browse.title')}</h1>
          <p className="text-white/85">{t('browse.sub')}</p>
        </div>
      </section>
      <div className="card -mt-8 relative grid grid-cols-2 gap-3 md:grid-cols-4">
        <input className="input" placeholder={t('common.city')} value={f.city} onChange={(e) => set('city', e.target.value)} />
        <input className="input" type="datetime-local" aria-label={t('common.from')} value={f.from} onChange={(e) => set('from', e.target.value)} />
        <input className="input" type="datetime-local" aria-label={t('common.to')} value={f.to} onChange={(e) => set('to', e.target.value)} />
        <input className="input" placeholder={t('browse.brand')} value={f.brand} onChange={(e) => set('brand', e.target.value)} />
        <select className="input" value={f.transmission} onChange={(e) => set('transmission', e.target.value)}><option value="">{t('browse.transmission')}</option><option value="AUTOMATIC">{tr("Automatic")}</option><option value="MANUAL">{tr("Manual")}</option></select>
        <select className="input" value={f.fuelType} onChange={(e) => set('fuelType', e.target.value)}><option value="">{t('browse.fuel')}</option>{['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC'].map((x) => <option key={x}>{x}</option>)}</select>
        <select className="input" value={f.sort} onChange={(e) => set('sort', e.target.value)}><option value="newest">{t('browse.newest')}</option><option value="price_asc">{t('browse.priceAsc')}</option><option value="price_desc">{t('browse.priceDesc')}</option></select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.delivery} onChange={(e) => set('delivery', e.target.checked)} />{t('browse.deliveryOnly')}</label>
      </div>
      <div className="flex gap-2"><button className={view === 'list' ? 'btn-primary' : 'btn-ghost'} onClick={() => setView('list')}>{t('browse.list')}</button><button className={view === 'map' ? 'btn-primary' : 'btn-ghost'} onClick={() => setView('map')}>{t('browse.map')}</button></div>
      {q.isLoading && <Spinner />}
      {!!q.error && <ErrorBox error={q.error} />}
      {q.data && !q.data.items.length && <p className="p-8 text-center text-slate-500">{t('browse.noResults')}</p>}
      {q.data && view === 'map' && <MapView height={480} points={q.data.items.map((c: any) => ({ id: c.id, lat: c.store.lat, lng: c.store.lng, label: `${c.brand} ${c.model} — ${jod(c.discountedPricing.perDay ?? c.pricing?.pricePerDay)}` }))} />}
      {q.data && view === 'list' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{q.data.items.map((c: any) => <CarCard key={c.id} c={c} />)}</div>
      )}
      {q.data && <Pager page={f.page} total={q.data.total} pageSize={q.data.pageSize} onPage={(p) => setF({ ...f, page: p })} />}
    </div>
  );
}

export function PriceTag({ base, discounted, suffix }: { base?: number | string | null; discounted?: number | null; suffix?: string }) {
  if (base == null) return null;
  const b = Number(base);
  const has = discounted != null && discounted < b;
  return <span>{has && <s className="me-1 text-slate-400">{b.toFixed(3)}</s>}<b className="text-brand-700 dark:text-brand-500">{(has ? discounted! : b).toFixed(3)} JOD</b>{suffix && <span className="text-xs text-slate-500"> {suffix}</span>}</span>;
}

function CarCard({ c }: { c: any }) {
  const { t } = useTranslation();
  return (
    <Link to={`/cars/${c.id}`} className="card group block overflow-hidden p-0 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-600/20">
      {c.images[0] ? <img src={c.images[0].url} alt="" className="h-44 w-full object-cover transition group-hover:scale-105" loading="lazy" /> : <div className="flex h-44 items-center justify-center bg-slate-200 text-slate-400 dark:bg-slate-700"><Ico e="🚗" className="h-10 w-10" /></div>}
      <div className="space-y-1 p-3">
        <div className="flex items-center justify-between"><h3 className="font-semibold">{c.brand} {c.model} <span className="text-xs text-slate-500">{c.year}</span></h3>{!!c.discounts?.length && <span className="badge bg-red-100 text-red-700">-</span>}</div>
        <div className="text-xs text-slate-500">{c.store.name} · {c.store.city} · <Ico e="★" className="inline-block h-3 w-3 fill-amber-400 text-amber-400" /> {c.store.ratingAvg.toFixed(1)}</div>
        <div className="text-xs text-slate-500">{c.transmission} · {c.fuelType} · {c.seats} {t('browse.seats')}</div>
        <PriceTag base={c.pricing?.pricePerDay} discounted={c.discountedPricing.perDay} suffix={t('browse.perDay')} />
      </div>
    </Link>
  );
}
