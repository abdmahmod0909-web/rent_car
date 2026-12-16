import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { fmtDateTime } from '../../lib/date';
import { Empty, ErrorBox, MapView, Spinner } from '../../components/ui';

export default function LiveMap() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['live'], queryFn: async () => (await api.get('/tracking/live')).data as any[], refetchInterval: 15_000 });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const withPos = q.data!.filter((b) => b.lastPoint);
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">{t('nav.map')}</h1>
      {!q.data!.length && <Empty />}
      {withPos.length > 0 && <MapView height={420} points={withPos.map((b) => ({ id: b.id, lat: b.lastPoint.lat, lng: b.lastPoint.lng, label: `${b.car.brand} ${b.car.model} · ${b.customer.fullName}` }))} />}
      {q.data!.map((b) => (
        <Link key={b.id} to={`/owner/orders/${b.id}`} className="card flex justify-between text-sm"><span>{b.car.brand} {b.car.model} ({b.car.plateNumber}) · {b.customer.fullName} {b.customer.phone}</span><span>{b.geofenceState === 'OUTSIDE' ? `⚠ ${t('tracking.outside')}` : b.trackingLost ? `📡 ${t('tracking.lost')}` : b.lastPoint ? fmtDateTime(b.lastPoint.recordedAt) : '—'}</span></Link>
      ))}
    </div>
  );
}
