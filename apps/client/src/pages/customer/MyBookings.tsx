import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { Empty, ErrorBox, Pager, Spinner, StatusBadge } from '../../components/ui';
import { ArrowForward } from '../../components/Icon';

export default function MyBookings({ store = false }: { store?: boolean }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['bookings', store, page, status], queryFn: async () => (await api.get(store ? '/bookings/store' : '/bookings/mine', { params: { page, pageSize: 10, ...(status && { status }) } })).data });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-bold">{store ? t('nav.orders') : t('nav.bookings')}</h1>
        <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">—</option>{['PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'READY', 'ACTIVE', 'RETURNED', 'COMPLETED', 'CANCELLED', 'DISPUTED'].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select></div>
      {q.isLoading && <Spinner />}
      {!!q.error && <ErrorBox error={q.error} />}
      {q.data && !q.data.items.length && <Empty />}
      {q.data?.items.map((b: any) => (
        <Link key={b.id} to={store ? `/owner/orders/${b.id}` : `/bookings/${b.id}`} className="card flex items-center justify-between gap-3 hover:shadow-md">
          <div><div className="font-semibold">{b.car.brand} {b.car.model}</div><div className="text-xs text-slate-500">{b.reference} · {new Date(b.startAt).toLocaleDateString()} <ArrowForward className="inline-block h-3 w-3" /> {new Date(b.endAt).toLocaleDateString()}{store && ` · ${b.customer.fullName}`}</div></div>
          <div className="text-end"><StatusBadge status={b.status} /><div className="mt-1 text-sm font-medium">{b.priceBreakdown ? `${Number(b.priceBreakdown.total).toFixed(3)} ${b.priceBreakdown.currency}` : ''}</div></div>
        </Link>
      ))}
      {q.data && <Pager page={page} total={q.data.total} pageSize={10} onPage={setPage} />}
    </div>
  );
}
