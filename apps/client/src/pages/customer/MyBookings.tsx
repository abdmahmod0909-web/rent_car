import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { Car } from 'lucide-react';
import { Empty, ErrorBox, PageHeader, Pager, Skeleton, StatusBadge } from '../../components/ui';
import { ArrowForward, ChevronForward } from '../../components/Icon';
import { fmtDate } from '../../lib/date';
import { tr } from '../../lib/tr';

const STATUSES = ['PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'DISPUTED'];

export default function MyBookings({ store = false }: { store?: boolean }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['bookings', store, page, status], queryFn: async () => (await api.get(store ? '/bookings/store' : '/bookings/mine', { params: { page, pageSize: 10, ...(status && { status }) } })).data });
  return (
    <div>
      <PageHeader title={store ? t('nav.orders') : t('nav.bookings')} actions={
        <select className="input w-48" aria-label={t('common.status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">{tr('All statuses')}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select>} />
      {q.isLoading && <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}
      {!!q.error && <ErrorBox error={q.error} />}
      {q.data && !q.data.items.length && <div className="card"><Empty title={status ? undefined : store ? tr('No orders yet') : tr('No bookings yet')} action={!store && !status ? <Link className="btn-primary mt-2" to="/browse">{t('landing.hero.cta')}</Link> : undefined} /></div>}
      <ul className="space-y-3">
        {q.data?.items.map((b: any) => (
          <li key={b.id}><Link to={store ? `/owner/orders/${b.id}` : `/bookings/${b.id}`} className="card card-hover flex items-center gap-4">
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500 dark:bg-zinc-800 sm:flex"><Car className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold"><bdi>{b.car.brand} {b.car.model}</bdi></div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500"><bdi>{fmtDate(b.startAt)}</bdi><ArrowForward className="h-3 w-3" /><bdi>{fmtDate(b.endAt)}</bdi></div>
              <div className="mt-0.5 truncate text-xs text-zinc-500"><bdi>{b.reference}</bdi>{store && <> · <bdi>{b.customer.fullName}</bdi></>}</div>
            </div>
            <div className="shrink-0 text-end"><StatusBadge status={b.status} /><div className="mt-1.5 text-sm font-semibold tabular-nums"><bdi>{b.priceBreakdown ? `${Number(b.priceBreakdown.total).toFixed(3)} ${b.priceBreakdown.currency}` : ''}</bdi></div></div>
            <ChevronForward className="hidden h-4 w-4 shrink-0 text-zinc-400 sm:block" />
          </Link></li>
        ))}
      </ul>
      {q.data && <Pager page={page} total={q.data.total} pageSize={10} onPage={setPage} />}
    </div>
  );
}
