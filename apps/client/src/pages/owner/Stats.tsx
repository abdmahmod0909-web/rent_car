import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar as RBar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api';
import { Empty, ErrorBox, PageHeader, Skeleton } from '../../components/ui';
import { Bar, CHART, ChartTooltip, Kpi, Section, axisProps, gridProps } from '../../components/dash';
import { tr, trStatus } from '../../lib/tr';

const money = (v: number) => `${Number(v ?? 0).toFixed(3)} ${tr('JOD')}`;

export function useOwnerStats(days: number) {
  return useQuery({ queryKey: ['owner-stats', days], queryFn: async () => (await api.get('/owner/stats', { params: { days } })).data });
}

export default function OwnerStats() {
  const [days, setDays] = useState(30);
  const q = useOwnerStats(days);
  if (q.isLoading) return <div className="space-y-5"><Skeleton className="h-9 w-48" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-72" /></div>;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data, t = d.totals;
  const statuses = Object.entries(d.statusBreakdown as Record<string, number>).map(([name, value]) => ({ name: trStatus(name), value }));
  const hasData = t.bookings > 0 || t.requests > 0;
  return (
    <div className="space-y-6">
      <PageHeader title={tr('Statistics')} actions={
        <div className="flex gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900" role="tablist">
          {[7, 30, 90, 365].map((n) => <button key={n} role="tab" aria-selected={days === n} onClick={() => setDays(n)} className={`h-8 rounded-md px-3 text-xs font-medium transition duration-fast ${days === n ? 'bg-brand-600 text-white shadow-sm' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'}`}>{n === 365 ? '1y' : `${n}d`}</button>)}
        </div>
      } />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon="💰" label="Net revenue" value={money(t.net)} trend={d.previous.netChange} sub={d.previous.net != null ? tr('{{n}} previous period', { n: money(d.previous.net) }) : undefined} />
        <Kpi icon="📋" label="Accepted bookings" value={t.bookings} sub={tr('{{n}} previous period', { n: d.previous.bookings })} />
        <Kpi icon="🧮" label="Avg booking value" value={money(t.avgBookingValue)} sub={tr('{{n}} days avg rental', { n: t.avgRentalDays.toFixed(1) })} />
        <Kpi icon="⭐" label="Rating" value={d.rating.count ? `${Number(d.rating.average).toFixed(1)} / 5` : '—'} sub={tr('{{n}} reviews', { n: d.rating.count })} />
        <Kpi icon="📨" label="Booking requests" value={t.requests} />
        <Kpi icon="🚫" label="Cancellation rate" value={`${(t.cancellationRate * 100).toFixed(0)}%`} sub={tr('{{n}} cancelled / rejected', { n: t.cancelled })} subClass={t.cancellationRate > 0.3 ? 'text-red-500' : ''} />
        <Kpi icon="👥" label="Customers" value={t.customers} />
        <Kpi icon="🔁" label="Repeat customers" value={t.repeatCustomers} sub={t.customers ? tr('{{n}}% of customers', { n: Math.round((t.repeatCustomers / t.customers) * 100) }) : ''} />
      </div>

      {!hasData && <div className="card"><Empty title={tr('No bookings in this period yet — charts will fill in as orders arrive.')} /></div>}

      <div className="grid gap-4 xl:grid-cols-3">
        <Section className="xl:col-span-2" title={tr('Net revenue per day')}>
          <div dir="ltr" className="h-64"><ResponsiveContainer><AreaChart data={d.series} margin={{ left: -16, right: 4, top: 4 }}>
            <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2563eb" stopOpacity={0.28} /><stop offset="1" stopColor="#2563eb" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid {...gridProps} /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} minTickGap={28} {...axisProps} /><YAxis {...axisProps} />
            <Tooltip content={<ChartTooltip fmt={(v) => money(v)} />} cursor={{ stroke: '#a1a1aa55' }} />
            <Area type="monotone" name={tr('Net revenue')} dataKey="revenue" stroke="#2563eb" strokeWidth={2} fill="url(#rev)" animationDuration={700} /></AreaChart></ResponsiveContainer></div>
        </Section>
        <Section title={tr('Orders by status (all time)')}>
          <div dir="ltr" className="h-48"><ResponsiveContainer><PieChart><Pie data={statuses} dataKey="value" nameKey="name" innerRadius={50} outerRadius={76} paddingAngle={3} stroke="none" animationDuration={700}>{statuses.map((_, i) => <Cell key={i} fill={CHART[i % CHART.length]} />)}</Pie><Tooltip content={<ChartTooltip />} /></PieChart></ResponsiveContainer></div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">{statuses.map((s, i) => <li key={s.name} className="flex items-center gap-1.5"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: CHART[i % CHART.length] }} /><span className="truncate text-zinc-500">{s.name}</span><b className="ms-auto tabular-nums">{s.value}</b></li>)}</ul>
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={tr('Bookings per day')} action={<span className="flex items-center gap-3 text-[11px] text-zinc-500"><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-brand-600" />{tr('accepted ·').replace(/[·\s]+$/, '')}</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-cyan-500" />{tr('all requests')}</span></span>}>
          <div dir="ltr" className="h-52"><ResponsiveContainer><BarChart data={d.series} margin={{ left: -24, right: 4, top: 4 }}><CartesianGrid {...gridProps} /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} minTickGap={28} {...axisProps} /><YAxis allowDecimals={false} {...axisProps} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: '#a1a1aa22' }} /><RBar name={tr('accepted ·').replace(/[·\s]+$/, '')} dataKey="bookings" fill="#2563eb" radius={[4, 4, 0, 0]} animationDuration={600} /><RBar name={tr('all requests')} dataKey="requests" fill="#06b6d4" radius={[4, 4, 0, 0]} animationDuration={600} /></BarChart></ResponsiveContainer></div>
        </Section>
        <Section title={tr('Top cars by revenue')}>
          {!d.topCars.length ? <Empty title={tr('No data yet')} /> : (
            <div className="space-y-4">{d.topCars.map((c: any, i: number) => {
              const max = d.topCars[0].revenue || 1;
              return <div key={c.carId} className="space-y-1.5"><div className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate"><b className="me-1.5 text-zinc-400 tabular-nums">{i + 1}</b>{c.name}</span><span className="shrink-0 text-xs text-zinc-500">{c.bookings} · <b className="text-zinc-900 dark:text-zinc-100">{money(c.revenue)}</b></span></div><Bar value={c.revenue / max} /></div>;
            })}</div>
          )}
        </Section>
      </div>
    </div>
  );
}
