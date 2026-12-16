import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { motion } from 'framer-motion';
import CarCard from '../components/CarCard';
import { Ico, ArrowForward } from '../components/Icon';

const SERVICES: [string, string][] = [['💸', 'price'], ['🚚', 'deliv'], ['📝', 'contract'], ['💳', 'pay'], ['💬', 'chat'], ['📸', 'photos'], ['📍', 'track'], ['🌍', 'lang']];

const rise = { hide: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } } };

export default function Landing() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const user = useAuth((s) => s.user);
  const [f, setF] = useState({ city: '', from: '', to: '' });
  const [open, setOpen] = useState<number | null>(0);
  const cars = useQuery({ queryKey: ['landing-cars'], queryFn: async () => (await api.get('/cars', { params: { pageSize: 6 } })).data });
  const areas = useQuery({ queryKey: ['areas'], queryFn: async () => (await api.get('/areas')).data as any[] });
  const go = (e: FormEvent) => { e.preventDefault(); const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v)); nav(`/browse?${p}`); };

  return (
    <div className="space-y-16 pb-8">
      {/* Hero: full-bleed photo, dark side under the text. The photo carries no lettering, so it is flipped in RTL to keep the car opposite the copy. */}
      <section className="hero hero-photo relative isolate overflow-hidden text-white">
        <picture className="absolute inset-0 -z-10 rtl:-scale-x-100">
          <source media="(min-width: 768px)" srcSet="/hero-car.webp" />
          <img src="/hero-car-sm.webp" alt="" width={2000} height={1181} fetchPriority="high" decoding="async" className="hero-zoom h-[19rem] w-full object-cover md:h-full md:object-[70%_62%]" />
        </picture>
        <div aria-hidden className="hero-shade absolute inset-0 -z-10" />
        <div className="container-x relative flex min-h-[38rem] items-end pb-40 pt-56 md:min-h-[40rem] md:items-center md:pb-44 md:pt-20">
          <motion.div className="max-w-xl space-y-6" initial="hide" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
            <motion.span variants={rise} className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/40 px-3.5 py-1 text-sm font-medium text-white/90"><Ico e="📍" className="h-3.5 w-3.5 text-brand-500" /> {t('landing.hero.badge')}</motion.span>
            <motion.h1 variants={rise} className="text-balance text-4xl font-extrabold leading-[1.1] sm:text-5xl lg:text-6xl rtl:leading-[1.35]">{t('landing.hero.title')}</motion.h1>
            <motion.p variants={rise} className="max-w-lg text-base text-white/75 sm:text-lg">{t('landing.hero.sub')}</motion.p>
            <motion.div variants={rise} className="flex flex-wrap gap-3">
              <Link to="/browse" className="group inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-semibold text-zinc-950 transition hover:bg-zinc-200">{t('landing.hero.cta')} <span className="transition-transform group-hover:translate-x-1 rtl:group-hover:-translate-x-1"><ArrowForward className="h-4 w-4" /></span></Link>
              {!user && <Link to="/register" className="inline-flex h-12 items-center rounded-xl border border-white/25 bg-black/30 px-6 font-semibold transition hover:border-white/50 hover:bg-white/10">{t('landing.hero.cta2')}</Link>}
            </motion.div>
            <motion.ul variants={rise} className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-sm text-white/75">
              {([['🚚', 'deliv'], ['📝', 'contract'], ['💳', 'pay']] as const).map(([e, k]) => <li key={k} className="inline-flex items-center gap-2"><Ico e={e} className="h-4 w-4 text-brand-500" />{t(`landing.svc.${k}`)}</li>)}
            </motion.ul>
          </motion.div>
        </div>
      </section>

      {/* Search card overlapping hero */}
      <div className="container-x relative z-10 !-mt-24"><form onSubmit={go} className="card grid gap-3 p-5 shadow-xl sm:grid-cols-[1.2fr_1fr_1fr_auto]">
        <select aria-label={t('common.city')} className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">{t('common.city')}</option>{areas.data?.map((a) => <option key={a.id} value={a.nameEn}>{i18n.language === 'ar' ? a.nameAr : a.nameEn}</option>)}</select>
        <input className="input" type="datetime-local" aria-label={t('common.from')} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <input className="input" type="datetime-local" aria-label={t('common.to')} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        <button className="btn-primary h-10 px-8"><Ico e="🔍" className="h-4 w-4" /> {t('landing.hero.search')}</button>
      </form></div>

      {/* Stats (real numbers from the API where available) */}
      <section className="container-x grid grid-cols-2 gap-4 text-center md:grid-cols-4">
        {[[cars.data ? String(cars.data.total) : '–', t('landing.stats.cars')], [areas.data ? String(areas.data.length) : '–', t('landing.stats.stores')], ['🔒', t('landing.stats.secure')], ['💬', t('landing.stats.support')]].map(([v, l]) => (
          <div key={l} className="card"><div className="flex h-9 items-center justify-center text-3xl font-bold text-brand-600">{/^\p{Extended_Pictographic}/u.test(v) ? <Ico e={v} className="h-7 w-7" /> : v}</div><div className="text-sm text-slate-500">{l}</div></div>
        ))}
      </section>

      {/* How it works */}
      <section className="container-x space-y-6">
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
      <section className="container-x space-y-6">
        <h2 className="text-center text-3xl font-extrabold">{t('landing.svc.title')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map(([icon, k]) => (
            <div key={k} className="card space-y-2 transition hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-600/20">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100"><Ico e={icon} className="h-5 w-5" /></div>
              <h3 className="font-bold">{t(`landing.svc.${k}`)}</h3><p className="text-sm text-slate-600 dark:text-slate-300">{t(`landing.svc.${k}d`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured cars (real data) */}
      {!!cars.data?.items?.length && (
        <section className="container-x space-y-6">
          <div className="flex items-end justify-between"><h2 className="text-3xl font-extrabold">{t('landing.feat.title')}</h2><Link to="/browse" className="font-semibold text-brand-600">{t('landing.feat.all')} <ArrowForward className="ms-1 inline-block h-4 w-4" /></Link></div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cars.data.items.map((c: any, i: number) => <CarCard key={c.id} c={c} index={i} to={`/cars/${c.id}`} />)}
          </div>
        </section>
      )}

      {/* Owners CTA */}
      <div className="container-x">
      <section className="hero relative overflow-hidden rounded-3xl p-8 text-white sm:p-12">
        <div className="hero-glow absolute inset-0" />
        <div className="relative grid items-center gap-6 md:grid-cols-2">
          <div className="space-y-3"><h2 className="text-3xl font-extrabold">{t('landing.own.title')}</h2><p className="text-white/85">{t('landing.own.sub')}</p>
            {user?.role !== 'RENTAL_OWNER' && <Link to="/register" className="inline-block rounded-xl bg-white px-6 py-3 font-bold text-brand-700 shadow-lg">{t('landing.own.cta')} <ArrowForward className="ms-1 inline-block h-4 w-4" /></Link>}</div>
          <ul className="space-y-2">{['b1', 'b2', 'b3', 'b4'].map((k) => <li key={k} className="flex items-center gap-3 rounded-xl bg-white/10 p-3"><Ico e="✅" className="h-5 w-5 shrink-0" />{t(`landing.own.${k}`)}</li>)}</ul>
        </div>
      </section>
      </div>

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
