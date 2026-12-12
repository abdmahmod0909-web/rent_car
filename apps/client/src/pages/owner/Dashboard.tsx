import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Spinner, StatusBadge } from '../../components/ui';

export default function OwnerDashboard() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['owner-dash'], queryFn: async () => (await api.get('/owner/dashboard')).data, retry: false, refetchInterval: 30_000 });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <div className="card space-y-3"><p>{t('owner.createStore')}</p><Link to="/owner/store" className="btn-primary">{t('owner.createStore')}</Link></div>;
  const d = q.data;
  const kpi = (label: string, v: string) => <div className="card"><div className="text-xs text-slate-500">{label}</div><div className="text-xl font-bold">{v}</div></div>;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3"><h1 className="text-2xl font-bold">{d.store.name}</h1><StatusBadge status={d.store.status} /></div>
      {d.alerts.map((a: any, i: number) => <div key={i} className={`rounded-lg p-3 text-sm ${a.severity === 'danger' ? 'bg-red-100 text-red-800' : a.severity === 'warning' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>{a.message}</div>)}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpi(`${t('owner.revenue')} (30d)`, `${d.earnings.last30Net.toFixed(3)}`)}
        {kpi(t('owner.revenue'), `${d.earnings.net.toFixed(3)}`)}
        {kpi(t('owner.balance'), `${Number(d.earnings.payableBalance ?? 0).toFixed(3)}`)}
        {kpi(t('nav.orders'), `${d.pendingApprovals} ⏳ · ${d.activeRentals.length} ▶`)}
      </div>
      <section><h2 className="mb-2 font-semibold">{t('status.ACTIVE')}</h2>
        {d.activeRentals.map((b: any) => <Link key={b.id} to={`/owner/orders/${b.id}`} className="card mb-2 block text-sm">{b.car.brand} {b.car.model} · {b.customer.fullName} · {new Date(b.endAt).toLocaleDateString()}{b.geofenceState === 'OUTSIDE' && ' ⚠'}{b.trackingLost && ' 📡'}</Link>)}
      </section>
      <section><h2 className="mb-2 font-semibold">{t('status.CONFIRMED')}</h2>
        {d.upcomingBookings.map((b: any) => <Link key={b.id} to={`/owner/orders/${b.id}`} className="card mb-2 block text-sm">{b.car.brand} {b.car.model} · {b.customer.fullName} · {new Date(b.startAt).toLocaleString()}</Link>)}
      </section>
      <section><h2 className="mb-2 font-semibold">{t('browse.sort')}</h2>
        {d.utilization.map((u: any) => <div key={u.carId} className="mb-2 text-sm"><div className="flex justify-between"><span>{u.name}</span><span>{Math.round(u.rate * 100)}%</span></div><div className="h-2 rounded bg-slate-200 dark:bg-slate-700"><div className="h-2 rounded bg-brand-600" style={{ width: `${u.rate * 100}%` }} /></div></div>)}
      </section>
    </div>
  );
}
