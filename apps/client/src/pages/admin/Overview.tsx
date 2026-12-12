import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api';
import { ErrorBox, Spinner } from '../../components/ui';

export default function Overview() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin-overview'], queryFn: async () => (await api.get('/admin/overview')).data });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data;
  const kpi = (l: string, v: string | number) => <div className="card"><div className="text-xs text-slate-500">{l}</div><div className="text-xl font-bold">{v}</div></div>;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t('admin.kpis')}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpi('GMV', `${d.gmv.toFixed(3)} ${d.currency}`)}{kpi(t('admin.platformFee'), `${d.platformRevenue.toFixed(3)} ${d.currency}`)}{kpi(t('common.tax'), d.taxCollected.toFixed(3))}{kpi(t('status.ACTIVE'), d.activeRentals)}
        {kpi(t('nav.users'), d.users.total)}{kpi(t('nav.stores'), `${d.stores.total} (${d.pendingStores} ⏳)`)}{kpi(t('nav.cars'), d.cars)}{kpi(t('nav.orders'), d.paidBookings)}
      </div>
      <div className="card"><h3 className="mb-2 font-semibold">GMV / {t('admin.platformFee')}</h3>
        <div className="h-64"><ResponsiveContainer><LineChart data={d.series}><CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Line type="monotone" dataKey="gmv" stroke="#0d9488" dot={false} /><Line type="monotone" dataKey="revenue" stroke="#f59e0b" dot={false} /></LineChart></ResponsiveContainer></div></div>
      <div className="card"><h3 className="mb-2 font-semibold">{t('nav.orders')}</h3>
        <div className="h-48"><ResponsiveContainer><BarChart data={d.series}><CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" /><XAxis dataKey="date" tickFormatter={(s) => s.slice(5)} fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Bar dataKey="bookings" fill="#0d9488" /></BarChart></ResponsiveContainer></div></div>
    </div>
  );
}
