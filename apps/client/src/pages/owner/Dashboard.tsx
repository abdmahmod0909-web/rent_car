import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ErrorBox, Spinner, StatusBadge } from '../../components/ui';
import { Kpi, useOwnerStats } from './Stats';
import { ArrowForward } from '../../components/Icon';
import { tr } from '../../lib/tr';

export default function OwnerDashboard() {
  const { t } = useTranslation();
  const stats = useOwnerStats(30);
  const q = useQuery({ queryKey: ['owner-dash'], queryFn: async () => (await api.get('/owner/dashboard')).data, retry: false, refetchInterval: 30_000 });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <div className="card space-y-3"><p>{t('owner.createStore')}</p><Link to="/owner/store" className="btn-primary">{t('owner.createStore')}</Link></div>;
  const d = q.data;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3"><h1 className="text-2xl font-bold">{d.store.name}</h1><StatusBadge status={d.store.status} /></div>
      {d.alerts.map((a: any, i: number) => <div key={i} className={`rounded-lg p-3 text-sm ${a.severity === 'danger' ? 'bg-red-100 text-red-800' : a.severity === 'warning' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>{String(a.message).replace('PENDING_APPROVAL', 'awaiting approval')}</div>)}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon="💰" label={`${t('owner.revenue')} (30d)`} value={`${d.earnings.last30Net.toFixed(3)} JOD`} sub={stats.data?.previous.netChange == null ? undefined : `${stats.data.previous.netChange >= 0 ? '▲' : '▼'} ${Math.abs(stats.data.previous.netChange * 100).toFixed(0)}% vs previous 30d`} subClass={(stats.data?.previous.netChange ?? 0) >= 0 ? 'text-brand-600' : 'text-red-500'} />
        <Kpi icon="🏦" label={t('owner.revenue')} value={`${d.earnings.net.toFixed(3)} JOD`} />
        <Kpi icon="🪙" label={t('owner.balance')} value={`${Number(d.earnings.payableBalance ?? 0).toFixed(3)} JOD`} />
        <Kpi icon="📋" label={t('nav.orders')} value={`${d.pendingApprovals} / ${d.activeRentals.length}`} sub={tr("pending / active")} />
      </div>
      {stats.data && (
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="card xl:col-span-2"><div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">{tr("Net revenue — last 30 days")}</h3><Link to="/owner/stats" className="text-xs font-semibold text-brand-600">{tr("All statistics")} <ArrowForward className="inline-block h-3.5 w-3.5" /></Link></div>
            <div className="h-48"><ResponsiveContainer><AreaChart data={stats.data.series}><defs><linearGradient id="dr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2563eb" stopOpacity={0.4} /><stop offset="1" stopColor="#2563eb" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(x) => x.slice(5)} fontSize={11} minTickGap={24} /><YAxis fontSize={11} /><Tooltip /><Area type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={2} fill="url(#dr)" /></AreaChart></ResponsiveContainer></div></div>
          <div className="card space-y-2 text-sm"><h3 className="font-semibold">{tr("Quick numbers (30d)")}</h3>
            {[['Paid bookings', stats.data.totals.bookings], ['Avg booking value', `${stats.data.totals.avgBookingValue.toFixed(3)} JOD`], ['Cancellation rate', `${(stats.data.totals.cancellationRate * 100).toFixed(0)}%`], ['Repeat customers', stats.data.totals.repeatCustomers], ['Rating', stats.data.rating.count ? `${Number(stats.data.rating.average).toFixed(1)} ★ (${stats.data.rating.count})` : '—']].map(([l, v]) => <div key={l as string} className="flex justify-between border-t pt-2 dark:border-slate-700"><span className="text-slate-500">{tr(l as string)}</span><b>{v}</b></div>)}</div>
        </div>
      )}
      {d.activeRentals.length > 0 && <section><h2 className="mb-2 font-semibold">{t('status.ACTIVE')}</h2>
        {d.activeRentals.map((b: any) => <Link key={b.id} to={`/owner/orders/${b.id}`} className="card mb-2 block text-sm">{b.car.brand} {b.car.model} · {b.customer.fullName} · {new Date(b.endAt).toLocaleDateString()}{b.geofenceState === 'OUTSIDE' && ' ⚠'}{b.trackingLost && ' 📡'}</Link>)}
      </section>}
      {d.upcomingBookings.length > 0 && <section><h2 className="mb-2 font-semibold">{tr("Upcoming handovers")}</h2>
        {d.upcomingBookings.map((b: any) => <Link key={b.id} to={`/owner/orders/${b.id}`} className="card mb-2 block text-sm">{b.car.brand} {b.car.model} · {b.customer.fullName} · {new Date(b.startAt).toLocaleString()}</Link>)}
      </section>}
      {d.utilization.length > 0 && <section><h2 className="mb-2 font-semibold">{tr("Car utilization (30 days)")}</h2>
        {d.utilization.map((u: any) => <div key={u.carId} className="mb-2 text-sm"><div className="flex justify-between"><span>{u.name}</span><span>{Math.round(u.rate * 100)}%</span></div><div className="h-2 rounded bg-slate-200 dark:bg-slate-700"><div className="h-2 rounded bg-brand-600" style={{ width: `${u.rate * 100}%` }} /></div></div>)}
      </section>}
    </div>
  );
}
