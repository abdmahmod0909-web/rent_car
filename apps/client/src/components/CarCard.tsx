import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Car, Fuel, MapPin, Settings2, Star, Users } from 'lucide-react';
import { ArrowForward } from './Icon';
import { tr, trEnum } from '../lib/tr';

const jod = (v: number | string) => Number(v).toFixed(3);

/** Premium vehicle card: fixed 4:3 image, name + year, spec chips, store/rating, price footer. Image is never stretched (object-cover in a fixed ratio). */
export default function CarCard({ c, to, footer, status, index = 0 }: { c: any; to?: string; footer?: ReactNode; status?: ReactNode; index?: number }) {
  const { t } = useTranslation();
  const base = Number(c.pricing?.pricePerDay ?? NaN);
  const disc = c.discountedPricing?.perDay;
  const hasDisc = disc != null && !Number.isNaN(base) && disc < base;
  const off = hasDisc ? Math.round((1 - disc / base) * 100) : 0;
  const body = (
    <>
      <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-zinc-800">
        {c.images?.[0]
          ? <img src={c.images[0].url} alt={`${c.brand} ${c.model}`} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]" />
          : <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-100 to-zinc-200 text-zinc-300 dark:from-zinc-800 dark:to-zinc-900 dark:text-zinc-600"><Car className="h-14 w-14" strokeWidth={1.25} /></div>}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          {status ?? <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-emerald-700 shadow-sm backdrop-blur dark:bg-zinc-900/85 dark:text-emerald-400"><i className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{tr('Available')}</span>}
          {hasDisc && <span dir="ltr" className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">-{off}%</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2"><h3 className="truncate text-base font-semibold">{c.brand} {c.model}</h3><span className="shrink-0 text-xs tabular-nums text-zinc-400">{c.year}</span></div>
          {!c.store && c.plateNumber && <div className="text-xs tabular-nums text-zinc-500">{c.plateNumber}</div>}
          {c.store && <div className="flex items-center gap-1.5 text-xs text-zinc-500"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{c.store.name}{c.store.city ? ` · ${tr(c.store.city)}` : ''}</span>{c.store.ratingAvg != null && <span className="ms-auto flex shrink-0 items-center gap-0.5 font-medium text-zinc-700 dark:text-zinc-300"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{Number(c.store.ratingAvg).toFixed(1)}</span>}</div>}
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
          {c.transmission && <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-1 dark:bg-zinc-800"><Settings2 className="h-3 w-3" />{trEnum(c.transmission)}</span>}
          {c.fuelType && <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-1 dark:bg-zinc-800"><Fuel className="h-3 w-3" />{trEnum(c.fuelType)}</span>}
          {c.seats != null && <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-1 dark:bg-zinc-800"><Users className="h-3 w-3" />{c.seats} {t('browse.seats')}</span>}
        </div>
        <div className="mt-auto flex items-end justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          {Number.isNaN(base) ? <span /> : (
            <div className="leading-tight">
              {hasDisc && <s className="block text-xs text-zinc-400 tabular-nums">{jod(base)}</s>}
              <span className="text-lg font-semibold tabular-nums text-brand-700 dark:text-brand-500">{jod(hasDisc ? disc : base)}</span>
              <span className="ms-1 text-xs text-zinc-500">{tr('JOD')} {t('browse.perDay')}</span>
            </div>
          )}
          {footer ?? (to && <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 transition duration-base group-hover:bg-brand-600 group-hover:text-white dark:bg-zinc-800"><ArrowForward className="h-4 w-4" /></span>)}
        </div>
      </div>
    </>
  );
  const cls = 'card card-hover group flex h-full flex-col overflow-hidden p-0';
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 0.35, delay: Math.min(index, 5) * 0.05 }} className="h-full">
      {to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}
    </motion.div>
  );
}
