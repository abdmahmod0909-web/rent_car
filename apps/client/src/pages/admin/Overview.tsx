import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api';
import { ErrorBox, Spinner, StatusBadge } from '../../components/ui';
import { useAdminCounts } from '../../components/AdminLayout';
import { Ico, ArrowForward } from '../../components/Icon';
import { tr } from '../../lib/tr';

const COLORS = ['#2563eb', '#06b6d4', '#f59e0b', '#ef4444', '#64748b'];
const money = (v: number) => `${Number(v ?? 0).toFixed(3)} JOD`;
const when = (s: string) => new Date(s).toLocaleString();

function Widget({ title, to, children, className = '' }: { title: string; to?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`card flex flex-col gap-3 ${className}`}>
      <div className="flex items-center justify-between"><h3 className="font-semibold">{title}</h3>{to && <Link to={to} className="text-xs font-semibold text-brand-600">{tr("View all")} <ArrowForward className="inline-block h-3.5 w-3.5" /></Link>}</div>
      {children}
    </div>
  );
}
const Empty = () => <p className="py-4 text-center text-xs text-slate-400">{tr("Nothing to show")} </p>;
const useList = (key: string, url: string, params: object) => useQuery({ queryKey: ['admin-w', key], queryFn: async () => (await api.get(url, { params: { pageSize: 5, ...params } })).data, refetchInterval: 60_000 });

export default function Overview() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const counts = useAdminCounts();
  const stores = useList('stores', '/admin/stores', { status: 'PENDING_APPROVAL' });
  const disputesRaw = useList('disputes', '/admin/disputes', { status: 'OPEN' });
  const disputes = { data: disputesRaw.data && { items: (Array.isArray(disputesRaw.data) ? disputesRaw.data : disputesRaw.data.items).slice(0, 5) } };
  const cliq = useList('cliq', '/admin/payments', { method: 'CLIQ', status: 'PENDING' });
  const orders = useList('orders', '/admin/orders', { pageSize: 6 });
  const audit = useList('audit', '/admin/audit', { pageSize: 6 });
  const fin = useQuery({ queryKey: ['admin-w', 'finance'], queryFn: async () => (await api.get('/admin/finance')).data });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin-w'] });
  const approve = useMutation({ mutationFn: (id: string) => api.patch(`/admin/stores/${id}/status`, { status: 'APPROVED' }), onSuccess: () => { refresh(); void qc.invalidateQueries({ queryKey: ['admin-overview'] }); } });
  const confirmCliq = useMutation({ mutationFn: (id: string) => api.post(`/admin/payments/${id}/confirm-cliq`), onSuccess: refresh });

  if (counts.overview.isLoading) return <Spinner />;
  if (counts.overview.error) return <ErrorBox error={counts.overview.error} />;
  const d = counts.overview.data;
  const kpi = (icon: string, l: string, v: string | number, sub?: string) => (
    <div className="card flex items-center gap-3"><div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-700 sm:flex dark:bg-brand-500/15 dark:text-brand-100"><Ico e={icon} className="h-5 w-5" /></div><div><div className="text-xs text-slate-500">{tr(l)}</div><div className="text-lg font-bold">{v}</div>{sub && <div className="text-[11px] text-slate-400">{sub}</div>}</div></div>
  );
  const pie = (obj: Record<string, number>) => Object.entries(obj ?? {}).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('admin.kpis')}</h1>
        <div className="flex gap-2 text-sm">
          <Link to="/admin/stores" className="btn-ghost"><Ico e="🏪" className="h-4 w-4" /> {t('nav.stores')}{counts.stores > 0 && <b className="rounded-full bg-red-500 px-1.5 text-xs text-white">{counts.stores}</b>}</Link>
          <Link to="/admin/disputes" className="btn-ghost"><Ico e="⚖️" className="h-4 w-4" /> {t('nav.disputes')}{counts.disputes > 0 && <b className="rounded-full bg-red-500 px-1.5 text-xs text-white">{counts.disputes}</b>}</Link>
          <Link to="/admin/app-updates" className="btn-primary"><Ico e="📱" className="h-4 w-4" /> OTA</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpi('💰', 'GMV', money(d.gmv))}{kpi('🏦', t('admin.platformFee'), money(d.platformRevenue))}{kpi('🧾', t('common.tax'), money(d.taxCollected))}{kpi('🚗', t('status.ACTIVE'), d.activeRentals, 'rentals now')}
        {kpi('👥', t('nav.users'), d.users.total)}{kpi('🏪', t('nav.stores'), d.stores.total, tr('{{n}} pending', { n: d.pendingStores }))}{kpi('🚙', t('nav.cars'), d.cars)}{kpi('📋', t('nav.orders'), d.paidBookings, 'paid bookings')}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Widget title={tr("GMV & platform fee (30 days)")} className="xl:col-span-2">
          <div className="h-60"><ResponsiveContainer><LineChart data={d.series}><CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Line type="monotone" dataKey="gmv" stroke="#2563eb" strokeWidth={2} dot={false} /><Line type="monotone" dataKey="revenue" stroke="#06b6d4" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
        </Widget>
        <Widget title={tr("Stores by status")}>
          <div className="h-60"><ResponsiveContainer><PieChart><Pie data={pie(d.stores.byStatus)} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3} label>{pie(d.stores.byStatus).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
          <div className="flex flex-wrap justify-center gap-3 text-xs">{pie(d.stores.byStatus).map((s, i) => <span key={s.name} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{s.name}</span>)}</div>
        </Widget>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Widget title={tr('Store approvals ({{n}})', { n: counts.stores })} to="/admin/stores">
          {!stores.data?.items.length ? <Empty /> : stores.data.items.map((s: any) => (
            <div key={s.id} className="flex items-center justify-between gap-2 border-t pt-2 text-sm dark:border-slate-700"><div><b>{s.name}</b><div className="text-xs text-slate-500">{s.owner.fullName} · {s.city}</div></div><button className="btn-primary px-3 py-1 text-xs" onClick={() => approve.mutate(s.id)}>{t('admin.approve')}</button></div>
          ))}
        </Widget>
        <Widget title={tr('Open disputes ({{n}})', { n: counts.disputes })} to="/admin/disputes">
          {!disputes.data?.items.length ? <Empty /> : disputes.data.items.map((x: any) => (
            <div key={x.id} className="border-t pt-2 text-sm dark:border-slate-700"><div className="font-medium">{x.booking?.reference ?? x.bookingId}</div><div className="truncate text-xs text-slate-500">{x.reason}</div></div>
          ))}
        </Widget>
        <Widget title={tr('CliQ awaiting confirmation ({{n}})', { n: counts.cliq })} to="/admin/payments">
          {!cliq.data?.items.length ? <Empty /> : cliq.data.items.map((p: any) => (
            <div key={p.id} className="flex items-center justify-between gap-2 border-t pt-2 text-sm dark:border-slate-700"><div><b>{p.booking.reference}</b><div className="text-xs text-slate-500">{Number(p.amount).toFixed(3)} {p.currency} · {p.booking.store.name}</div></div><button className="btn-primary px-3 py-1 text-xs" onClick={() => confirmCliq.mutate(p.id)}>{t('common.confirm')}</button></div>
          ))}
        </Widget>

        <Widget title={t('nav.orders')} to="/admin/orders" className="xl:col-span-2">
          {!orders.data?.items.length ? <Empty /> : orders.data.items.map((o: any) => (
            <div key={o.id} className="flex items-center justify-between gap-2 border-t pt-2 text-sm dark:border-slate-700">
              <div><Link to={`/bookings/${o.id}`} className="font-medium text-brand-600">{o.reference}</Link><div className="text-xs text-slate-500">{o.car.brand} {o.car.model} · {o.store.name} · {o.customer.fullName}</div></div>
              <div className="text-end"><StatusBadge status={o.status} /><div className="text-xs">{o.priceBreakdown ? Number(o.priceBreakdown.total).toFixed(3) : ''}</div></div>
            </div>
          ))}
        </Widget>
        <Widget title={tr("Finance snapshot")} to="/admin/payments">
          {fin.data ? (
            <dl className="space-y-1 text-sm">
              {[['Fees (online)', fin.data.feesOnOnlinePayments], ['Refunds', fin.data.refundsTotal], ['Payouts', fin.data.payoutsTotal], ['Cash fees owed', fin.data.cashFeesOwedByStores], ['Deposit liability', fin.data.depositLiability]].map(([l, v]) => <div key={l as string} className="flex justify-between"><dt className="text-slate-500">{tr(l as string)}</dt><dd className="font-medium">{money(v as number)}</dd></div>)}
              {!!fin.data.storeBalances?.length && <div className="border-t pt-2 text-xs text-slate-500 dark:border-slate-700">{fin.data.storeBalances.slice(0, 3).map((b: any) => <div key={b.storeId} className="flex justify-between"><span>{b.name}</span><span>{money(b.payable)}</span></div>)}</div>}
            </dl>
          ) : <Spinner />}
        </Widget>

        <Widget title={tr("Bookings per day")} className="xl:col-span-2">
          <div className="h-44"><ResponsiveContainer><BarChart data={d.series}><CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Bar dataKey="bookings" fill="#2563eb" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Widget>
        <Widget title={tr("Recent activity")} to="/admin/audit">
          {!audit.data?.items.length ? <Empty /> : audit.data.items.map((a: any) => (
            <div key={a.id} className="border-t pt-2 text-xs dark:border-slate-700"><b>{a.action}</b> · {a.entity}<div className="text-slate-400">{a.actor?.fullName ?? 'system'} · {when(a.createdAt)}</div></div>
          ))}
        </Widget>
      </div>
    </div>
  );
}
