import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, jod } from '../../lib/api';
import { LayoutGrid, Map as MapIcon } from 'lucide-react';
import { Empty, ErrorBox, MapView, Pager, Skeleton } from '../../components/ui';
import { Ico } from '../../components/Icon';
import CarCard from '../../components/CarCard';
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
    <div className="space-y-6">
      <section className="hero relative overflow-hidden rounded-2xl p-6 text-white sm:p-10">
        <div className="hero-glow inset-0" />
        <div className="relative max-w-xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur"><Ico e="🚗" className="h-3.5 w-3.5" /> {t('app')}</span>
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t('browse.title')}</h1>
          <p className="text-white/70">{t('browse.sub')}</p>
        </div>
      </section>
      <div className="card -mt-12 relative z-10 grid grid-cols-2 gap-3 p-4 shadow-pop md:grid-cols-4">
        <input className="input" placeholder={t('common.city')} value={f.city} onChange={(e) => set('city', e.target.value)} />
        <input className="input" type="datetime-local" aria-label={t('common.from')} value={f.from} onChange={(e) => set('from', e.target.value)} />
        <input className="input" type="datetime-local" aria-label={t('common.to')} value={f.to} onChange={(e) => set('to', e.target.value)} />
        <input className="input" placeholder={t('browse.brand')} value={f.brand} onChange={(e) => set('brand', e.target.value)} />
        <select aria-label={t('browse.transmission')} className="input" value={f.transmission} onChange={(e) => set('transmission', e.target.value)}><option value="">{t('browse.transmission')}</option><option value="AUTOMATIC">{tr("Automatic")}</option><option value="MANUAL">{tr("Manual")}</option></select>
        <select aria-label={t('browse.fuel')} className="input" value={f.fuelType} onChange={(e) => set('fuelType', e.target.value)}><option value="">{t('browse.fuel')}</option>{['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC'].map((x) => <option key={x} value={x}>{tr(x)}</option>)}</select>
        <select aria-label={tr('Sort by')} className="input" value={f.sort} onChange={(e) => set('sort', e.target.value)}><option value="newest">{t('browse.newest')}</option><option value="price_asc">{t('browse.priceAsc')}</option><option value="price_desc">{t('browse.priceDesc')}</option></select>
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 rounded border-zinc-300 accent-brand-600" checked={f.delivery} onChange={(e) => set('delivery', e.target.checked)} />{t('browse.deliveryOnly')}</label>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">{q.data ? `${q.data.total} ${t('landing.stats.cars')}` : ''}</p>
        <div className="flex gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900" role="tablist">
          {([['list', LayoutGrid, t('browse.list')], ['map', MapIcon, t('browse.map')]] as const).map(([k, I, label]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition duration-fast ${view === k ? 'bg-brand-600 text-white shadow-sm' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'}`}><I className="h-3.5 w-3.5" />{label}</button>
          ))}
        </div>
      </div>
      {q.isLoading && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="card overflow-hidden p-0"><Skeleton className="aspect-[4/3] w-full rounded-none" /><div className="space-y-3 p-4"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-8 w-full" /></div></div>)}</div>}
      {!!q.error && <ErrorBox error={q.error} />}
      {q.data && !q.data.items.length && <div className="card"><Empty title={t('browse.noResults')} /></div>}
      {q.data && view === 'map' && <MapView height={480} points={q.data.items.map((c: any) => ({ id: c.id, lat: c.store.lat, lng: c.store.lng, label: `${c.brand} ${c.model} — ${jod(c.discountedPricing.perDay ?? c.pricing?.pricePerDay)}` }))} />}
      {q.data && view === 'list' && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{q.data.items.map((c: any, i: number) => <CarCard key={c.id} c={c} index={i} to={`/cars/${c.id}`} />)}</div>
      )}
      {q.data && <Pager page={f.page} total={q.data.total} pageSize={q.data.pageSize} onPage={(p) => setF({ ...f, page: p })} />}
    </div>
  );
}

export function PriceTag({ base, discounted, suffix }: { base?: number | string | null; discounted?: number | null; suffix?: string }) {
  if (base == null) return null;
  const b = Number(base);
  const has = discounted != null && discounted < b;
  return <span className="inline-flex flex-wrap items-baseline gap-x-1.5">{has && <s className="text-slate-400 tabular-nums">{b.toFixed(3)}</s>}<b className="text-brand-700 tabular-nums dark:text-brand-500">{(has ? discounted! : b).toFixed(3)} {tr('JOD')}</b>{suffix && <span className="text-xs text-slate-500"> {suffix}</span>}</span>;
}
