import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CalendarClock, Info, Radio } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api';
import { fmtDateTime } from '../../lib/date';
import { Empty, PageHeader, Skeleton, StatusBadge } from '../../components/ui';
import { Avatar, Bar, ChartTooltip, Kpi, Section, axisProps, gridProps } from '../../components/dash';
import { useOwnerStats } from './Stats';
import { ArrowForward } from '../../components/Icon';
import { tr } from '../../lib/tr';

const money = (v: number) => `${Number(v ?? 0).toFixed(3)} ${tr('JOD')}`;

function DashSkeleton() {
  return <div className="space-y-5"><Skeleton className="h-9 w-56" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-64" /></div>;
}

/** Reservation row: avatar, car + customer, dates, deep link. */
function Row({ b, when, live }: { b: any; when: string; live?: boolean }) {
  return (
    <Link to={`/owner/orders/${b.id}`} className="group flex items-center gap-3 rounded-lg p-2 transition duration-fast hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
      <Avatar name={b.customer.fullName} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{b.car.brand} {b.car.model}</div>
        <div className="truncate text-xs text-zinc-500">{b.customer.fullName} · {when}</div>
      </div>
      {live && (b.geofenceState === 'OUTSIDE' || b.trackingLost) && <span className="flex items-center gap-1 rounded-md bg-red-500/10 px-1.5 py-0.5 text-[11px] font-medium text-red-600">{b.trackingLost ? <Radio className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}</span>}
      <ArrowForward className="h-4 w-4 text-zinc-300 transition group-hover:text-brand-600 rtl:group-hover:-translate-x-0.5 group-hover:translate-x-0.5" />
    </Link>
  );
}

/** The API sends alerts in English plus a type and count; use a translated template when the dictionary has one. */
const alertText = (a: { type: string; message: string; count?: number }) => { const k = `ALERT_${a.type}`; const v = tr(k, { count: a.count ?? 0 }); return v === k ? a.message : v; };

export default function OwnerDashboard() {
  const { t } = useTranslation();
  const stats = useOwnerStats(30);
  const q = useQuery({ queryKey: ['owner-dash'], queryFn: async () => (await api.get('/owner/dashboard')).data, retry: false, refetchInterval: 30_000 });
  if (q.isLoading) return <DashSkeleton />;
  if (q.error) return <div className="card space-y-3"><p>{t('owner.createStore')}</p><Link to="/owner/store" className="btn-primary">{t('owner.createStore')}</Link></div>;
  const d = q.data;
  const s = stats.data;
  const quick: [string, string | number][] = s ? [
    ['Bookings', s.totals.bookings], ['Avg booking value', money(s.totals.avgBookingValue)], ['Cancellation rate', `${(s.totals.cancellationRate * 100).toFixed(0)}%`],
    ['Repeat customers', s.totals.repeatCustomers], ['Rating', s.rating.count ? `${Number(s.rating.average).toFixed(1)} / 5 (${s.rating.count})` : '—'],
  ] : [];
  return (
    <div className="space-y-6">
      <PageHeader title={<span className="flex items-center gap-3">{d.store.name}<StatusBadge status={d.store.status} /></span>} />
      {d.alerts.filter((a: any) => a.type !== 'PLATFORM_DEBT' /* shown by the layout on every page */).map((a: any, i: number) => {
        const tone = a.severity === 'danger' ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200' : a.severity === 'warning' ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200';
        const I = a.severity === 'info' ? Info : AlertTriangle;
        return <div key={i} className={`flex items-start gap-2.5 rounded-lg border p-3 text-sm ${tone}`}><I className="mt-0.5 h-4 w-4 shrink-0" />{alertText(a)}</div>;
      })}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon="💰" label={`${t('owner.revenue')} (${tr('30 days')})`} value={money(d.earnings.last30Net)} trend={s?.previous.netChange} />
        <Kpi icon="🏦" label={t('owner.revenue')} value={money(d.earnings.net)} />
        <Kpi icon="🪙" label={t('owner.debt')} value={money(d.fees?.owed ?? 0)} />
        <Kpi icon="📋" label={t('nav.orders')} value={`${d.pendingApprovals} / ${d.activeRentals.length}`} sub={tr('pending / active')} />
      </div>

      {s && (
        <div className="grid gap-4 xl:grid-cols-3">
          <Section className="xl:col-span-2" title={tr('Net revenue — last 30 days')} action={<Link to="/owner/stats" className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline">{tr('All statistics')} <ArrowForward className="h-3.5 w-3.5" /></Link>}>
            <div dir="ltr" className="h-56"><ResponsiveContainer><AreaChart data={s.series} margin={{ left: -16, right: 4, top: 4 }}>
              <defs><linearGradient id="dr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2563eb" stopOpacity={0.28} /><stop offset="1" stopColor="#2563eb" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid {...gridProps} /><XAxis dataKey="date" tickFormatter={(x) => x.slice(5)} minTickGap={28} {...axisProps} /><YAxis {...axisProps} />
              <Tooltip content={<ChartTooltip fmt={(v) => money(v)} />} cursor={{ stroke: '#a1a1aa55' }} />
              <Area type="monotone" name={tr('Net revenue')} dataKey="revenue" stroke="#2563eb" strokeWidth={2} fill="url(#dr)" animationDuration={700} /></AreaChart></ResponsiveContainer></div>
          </Section>
          <Section title={tr('Quick numbers (30d)')}>
            <dl className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">{quick.map(([l, v]) => <div key={l} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0"><dt className="text-zinc-500">{tr(l)}</dt><dd className="font-semibold tabular-nums"><bdi>{v}</bdi></dd></div>)}</dl>
          </Section>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={t('status.ACTIVE')}>
          {d.activeRentals.length ? <div className="-mx-2 space-y-0.5">{d.activeRentals.map((b: any) => <Row key={b.id} b={b} live when={`${tr('Until')} ${fmtDateTime(b.endAt)}`} />)}</div> : <Empty title={tr('No active rentals')} />}
        </Section>
        <Section title={<span className="inline-flex items-center gap-2"><CalendarClock className="h-4 w-4 text-zinc-400" />{tr('Upcoming handovers')}</span>}>
          {d.upcomingBookings.length ? <div className="-mx-2 space-y-0.5">{d.upcomingBookings.map((b: any) => <Row key={b.id} b={b} when={fmtDateTime(b.startAt)} />)}</div> : <Empty title={tr('No upcoming handovers')} />}
        </Section>
      </div>

      {d.utilization.length > 0 && (
        <Section title={tr('Car utilization (30 days)')}>
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{d.utilization.map((u: any) => <div key={u.carId} className="space-y-1.5"><div className="flex justify-between text-sm"><span className="truncate">{u.name}</span><span className="tabular-nums"><span className="me-2 text-xs text-zinc-500">{tr('{{n}} days booked', { n: u.days ?? 0 })}</span><b>{Math.round(u.rate * 100)}%</b></span></div><Bar value={u.rate} /></div>)}</div>
        </Section>
      )}
    </div>
  );
}
