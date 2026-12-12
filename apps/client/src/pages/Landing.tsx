import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { PriceTag } from './customer/Browse';

const SERVICES: [string, string][] = [['💸', 'price'], ['🚚', 'deliv'], ['📝', 'contract'], ['💳', 'pay'], ['💬', 'chat'], ['📸', 'photos'], ['📍', 'track'], ['🌍', 'lang']];

export default function Landing() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const user = useAuth((s) => s.user);
  const [f, setF] = useState({ city: '', from: '', to: '' });
  const [open, setOpen] = useState<number | null>(0);
  const cars = useQuery({ queryKey: ['landing-cars'], queryFn: async () => (await api.get('/cars', { params: { pageSize: 6 } })).data });
  const areas = useQuery({ queryKey: ['areas'], queryFn: async () => (await api.get('/areas')).data as any[] });
  const go = (e: FormEvent) => { e.preventDefault(); const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v)); nav(`/browse?${p}`); };

  return (
    <div className="space-y-16 pb-8">
      {/* Hero */}
      <section className="hero relative overflow-hidden px-4 pb-32 pt-16 text-white sm:rounded-b-[3rem]">
        <div className="hero-glow absolute inset-0" />
        <div className="absolute -bottom-24 -end-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 md:grid-cols-2">
          <div className="space-y-5">
            <span className="inline-block rounded-full bg-white/20 px-4 py-1 text-sm font-semibold">✨ {t('landing.hero.badge')}</span>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">{t('landing.hero.title')}</h1>
            <p className="max-w-lg text-lg text-white/85">{t('landing.hero.sub')}</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/browse" className="rounded-xl bg-white px-6 py-3 font-bold text-brand-700 shadow-lg transition hover:-translate-y-0.5">{t('landing.hero.cta')} →</Link>
              {!user && <Link to="/register" className="rounded-xl border border-white/60 px-6 py-3 font-semibold hover:bg-white/15">{t('landing.hero.cta2')}</Link>}
            </div>
          </div>
          <div className="relative hidden md:block">
            <div className="absolute inset-0 m-auto h-72 w-72 rounded-full bg-white/15 blur-xl" />
            <svg viewBox="0 0 480 260" className="relative w-full drop-shadow-2xl" aria-hidden="true">
              <ellipse cx="240" cy="232" rx="190" ry="14" fill="#000" opacity=".25" />
              <path d="M40 170c0-10 6-20 16-24l36-46c10-12 24-18 40-18h140c20 0 38 9 50 24l34 36c20 4 38 10 50 22 6 6 8 14 8 24v12c0 8-6 14-14 14h-28a46 46 0 0 0-92 0H186a46 46 0 0 0-92 0H54c-8 0-14-6-14-14z" fill="#fff" />
              <path d="M112 104c6-8 14-12 26-12h66v54H96zM224 92h36c12 0 22 5 30 14l22 40H224z" fill="rgb(var(--b-700))" opacity=".85" />
              <circle cx="140" cy="198" r="34" fill="rgb(var(--b-900))" /><circle cx="140" cy="198" r="15" fill="#fff" />
              <circle cx="332" cy="198" r="34" fill="rgb(var(--b-900))" /><circle cx="332" cy="198" r="15" fill="#fff" />
              <rect x="360" y="152" width="44" height="12" rx="6" fill="rgb(var(--accent))" />
            </svg>
          </div>
        </div>
      </section>

      {/* Search card overlapping hero */}
      <form onSubmit={go} className="card relative z-10 mx-auto -mt-32 grid w-[calc(100%-2rem)] max-w-5xl gap-3 p-5 shadow-xl sm:grid-cols-[1.2fr_1fr_1fr_auto]">
        <select className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">{t('common.city')}</option>{areas.data?.map((a) => <option key={a.id} value={a.nameEn}>{a.nameEn}</option>)}</select>
        <input className="input" type="datetime-local" aria-label={t('common.from')} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <input className="input" type="datetime-local" aria-label={t('common.to')} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        <button className="btn-primary px-8">🔍 {t('landing.hero.search')}</button>
      </form>

      {/* Stats (real numbers from the API where available) */}
      <section className="mx-auto grid max-w-5xl grid-cols-2 gap-4 px-4 text-center md:grid-cols-4">
        {[[cars.data ? String(cars.data.total) : '–', t('landing.stats.cars')], [areas.data ? String(areas.data.length) : '–', t('landing.stats.stores')], ['🔒', t('landing.stats.secure')], ['💬', t('landing.stats.support')]].map(([v, l]) => (
          <div key={l} className="card"><div className="text-3xl font-extrabold text-brand-600">{v}</div><div className="text-sm text-slate-500">{l}</div></div>
        ))}
      </section>

      {/* How it works */}
      <section className="mx-auto w-full max-w-7xl space-y-6 px-4">
        <h2 className="text-center text-3xl font-extrabold">{t('landing.how.title')}</h2>
        <div className="grid gap-4 md:grid-cols-4">
          {['s1', 's2', 's3', 's4'].map((k, i) => (
            <div key={k} className="card relative space-y-2 pt-8">
              <span className="absolute -top-4 start-4 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-500 font-bold text-white shadow-lg">{i + 1}</span>
              <h3 className="font-bold">{t(`landing.how.${k}t`)}</h3><p className="text-sm text-slate-600 dark:text-slate-300">{t(`landing.how.${k}d`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Services */}
      <section className="mx-auto w-full max-w-7xl space-y-6 px-4">
        <h2 className="text-center text-3xl font-extrabold">{t('landing.svc.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map(([icon, k]) => (
            <div key={k} className="card space-y-2 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-600/20">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-2xl dark:bg-brand-900">{icon}</div>
              <h3 className="font-bold">{t(`landing.svc.${k}`)}</h3><p className="text-sm text-slate-600 dark:text-slate-300">{t(`landing.svc.${k}d`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured cars (real data) */}
      {!!cars.data?.items?.length && (
        <section className="mx-auto w-full max-w-7xl space-y-6 px-4">
          <div className="flex items-end justify-between"><h2 className="text-3xl font-extrabold">{t('landing.feat.title')}</h2><Link to="/browse" className="font-semibold text-brand-600">{t('landing.feat.all')} →</Link></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cars.data.items.map((c: any) => (
              <Link key={c.id} to={`/cars/${c.id}`} className="card group block overflow-hidden p-0 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-600/20">
                {c.images[0] ? <img src={c.images[0].url} alt="" className="h-44 w-full object-cover transition group-hover:scale-105" loading="lazy" /> : <div className="hero flex h-44 items-center justify-center text-5xl">🚗</div>}
                <div className="space-y-1 p-4"><div className="font-bold">{c.brand} {c.model} <span className="text-xs text-slate-500">{c.year}</span></div><div className="text-xs text-slate-500">{c.store.name} · {c.store.city}</div><PriceTag base={c.pricing?.pricePerDay} discounted={c.discountedPricing.perDay} suffix={t('browse.perDay')} /></div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Owners CTA */}
      <section className="hero relative mx-auto w-[calc(100%-2rem)] max-w-7xl overflow-hidden rounded-3xl p-8 text-white sm:p-12">
        <div className="hero-glow absolute inset-0" />
        <div className="relative grid items-center gap-6 md:grid-cols-2">
          <div className="space-y-3"><h2 className="text-3xl font-extrabold">{t('landing.own.title')}</h2><p className="text-white/85">{t('landing.own.sub')}</p>
            {user?.role !== 'RENTAL_OWNER' && <Link to="/register" className="inline-block rounded-xl bg-white px-6 py-3 font-bold text-brand-700 shadow-lg">{t('landing.own.cta')} →</Link>}</div>
          <ul className="space-y-2">{['b1', 'b2', 'b3', 'b4'].map((k) => <li key={k} className="flex items-center gap-3 rounded-xl bg-white/15 p-3"><span>✅</span>{t(`landing.own.${k}`)}</li>)}</ul>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl space-y-4 px-4">
        <h2 className="text-center text-3xl font-extrabold">{t('landing.faq.title')}</h2>
        {[1, 2, 3, 4].map((n, i) => (
          <div key={n} className="card cursor-pointer" onClick={() => setOpen(open === i ? null : i)}>
            <div className="flex items-center justify-between font-semibold">{t(`landing.faq.q${n}`)}<span className="text-brand-600">{open === i ? '−' : '+'}</span></div>
            {open === i && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t(`landing.faq.a${n}`)}</p>}
          </div>
        ))}
      </section>
    </div>
  );
}
