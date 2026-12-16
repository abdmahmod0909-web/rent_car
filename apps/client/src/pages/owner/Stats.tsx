import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api';
import { ErrorBox, Spinner } from '../../components/ui';
import { Ico } from '../../components/Icon';
import { tr } from '../../lib/tr';

const COLORS = ['#2563eb', '#06b6d4', '#f59e0b', '#ef4444', '#64748b', '#8b5cf6', '#0ea5e9'];
const money = (v: number) => `${Number(v ?? 0).toFixed(3)} JOD`;
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v >= 0 ? '▲' : '▼'} ${Math.abs(v * 100).toFixed(0)}%`);

export function useOwnerStats(days: number) {
  return useQuery({ queryKey: ['owner-stats', days], queryFn: async () => (await api.get('/owner/stats', { params: { days } })).data });
}

export function Kpi({ icon, label, value, sub, subClass = '' }: { icon: string; label: string; value: string | number; sub?: string; subClass?: string }) {
  return (
    <div className="card flex items-center gap-3">
      <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg sm:flex bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-100"><Ico e={icon} className="h-5 w-5" /></div>
      <div className="min-w-0"><div className="truncate text-xs text-slate-500">{tr(label)}</div><div className="truncate text-lg font-bold">{value}</div>{sub && <div className={`text-[11px] ${subClass || 'text-slate-400'}`}>{sub}</div>}</div>
    </div>
  );
}

export default function OwnerStats() {
  const [days, setDays] = useState(30);
  const q = useOwnerStats(days);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data, t = d.totals;
  const statuses = Object.entries(d.statusBreakdown as Record<string, number>).map(([name, value]) => ({ name, value }));
  const hasData = t.bookings > 0 || t.requests > 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{tr("Statistics")}</h1>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[7, 30, 90, 365].map((n) => <button key={n} onClick={() => setDays(n)} className={`rounded-lg px-3 py-1 text-sm ${days === n ? 'bg-white font-semibold text-brand-700 shadow dark:bg-slate-700' : 'text-slate-500'}`}>{n === 365 ? '1y' : `${n}d`}</button>)}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon="💰" label={tr("Net revenue")} value={money(t.net)} sub={tr('{{pct}} vs previous {{days}}d', { pct: pct(d.previous.netChange), days })} subClass={d.previous.netChange == null ? '' : d.previous.netChange >= 0 ? 'text-brand-600' : 'text-red-500'} />
        <Kpi icon="📋" label={tr("Paid bookings")} value={t.bookings} sub={tr('{{n}} previous period', { n: d.previous.bookings })} />
        <Kpi icon="🧮" label={tr("Avg booking value")} value={money(t.avgBookingValue)} sub={tr('{{n}} days avg rental', { n: t.avgRentalDays.toFixed(1) })} />
        <Kpi icon="⭐" label={tr("Rating")} value={d.rating.count ? `${Number(d.rating.average).toFixed(1)} / 5` : '—'} sub={tr('{{n}} reviews', { n: d.rating.count })} />
        <Kpi icon="📨" label={tr("Booking requests")} value={t.requests} />
        <Kpi icon="🚫" label={tr("Cancellation rate")} value={`${(t.cancellationRate * 100).toFixed(0)}%`} sub={tr('{{n}} cancelled / rejected', { n: t.cancelled })} subClass={t.cancellationRate > 0.3 ? 'text-red-500' : ''} />
        <Kpi icon="👥" label={tr("Customers")} value={t.customers} />
        <Kpi icon="🔁" label={tr("Repeat customers")} value={t.repeatCustomers} sub={t.customers ? tr('{{n}}% of customers', { n: Math.round((t.repeatCustomers / t.customers) * 100) }) : ''} />
      </div>

      {!hasData && <div className="card text-center text-sm text-slate-500">{tr("No bookings in this period yet — charts will fill in as orders arrive.")}</div>}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card xl:col-span-2"><h3 className="mb-2 font-semibold">{tr("Net revenue per day")}</h3>
          <div className="h-64"><ResponsiveContainer><AreaChart data={d.series}>
            <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2563eb" stopOpacity={0.4} /><stop offset="1" stopColor="#2563eb" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} fontSize={11} minTickGap={20} /><YAxis fontSize={11} /><Tooltip formatter={(v: number) => money(v)} />
            <Area type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={2} fill="url(#rev)" /></AreaChart></ResponsiveContainer></div></div>
        <div className="card"><h3 className="mb-2 font-semibold">{tr("Orders by status (all time)")}</h3>
          <div className="h-52"><ResponsiveContainer><PieChart><Pie data={statuses} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={2}>{statuses.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div>
          <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs">{statuses.map((s, i) => <span key={s.name} className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{s.name} ({s.value})</span>)}</div></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card"><h3 className="mb-2 font-semibold">{tr("Bookings per day")}</h3>
          <div className="h-52"><ResponsiveContainer><BarChart data={d.series}><CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} fontSize={11} minTickGap={20} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Bar dataKey="bookings" fill="#2563eb" radius={[4, 4, 0, 0]} /><Bar dataKey="requests" fill="#06b6d4" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
          <p className="mt-1 text-xs text-slate-500"><span className="text-brand-600">■</span> {tr("paid ·")} <span className="text-cyan-500">■</span> {tr("all requests")}</p></div>
        <div className="card"><h3 className="mb-2 font-semibold">{tr("Top cars by revenue")}</h3>
          {!d.topCars.length ? <p className="py-8 text-center text-sm text-slate-400">{tr("No data yet")}</p> : (
            <div className="space-y-3">{d.topCars.map((c: any, i: number) => {
              const max = d.topCars[0].revenue || 1;
              return <div key={c.carId}><div className="flex justify-between text-sm"><span>{i + 1}. {c.name}</span><span className="text-slate-500">{c.bookings} bookings · {money(c.revenue)}</span></div><div className="mt-1 h-2 rounded bg-slate-200 dark:bg-slate-700"><div className="h-2 rounded bg-gradient-to-r from-brand-600 to-brand-500" style={{ width: `${(c.revenue / max) * 100}%` }} /></div></div>;
            })}</div>
          )}</div>
      </div>
    </div>
  );
}
