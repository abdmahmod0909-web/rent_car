import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Empty, ErrorBox, Spinner } from '../components/ui';
import { Ico } from '../components/Icon';

export default function Notifications() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: async () => (await api.get('/notifications')).data as any[] });
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); void qc.invalidateQueries({ queryKey: ['unread'] }); } });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center justify-between"><h1 className="flex items-center gap-2 text-xl font-bold"><Ico e="🔔" className="h-5 w-5" /></h1><button className="btn-ghost" onClick={() => readAll.mutate()}>{t('common.confirm')} <Ico e="✓" className="h-4 w-4" /></button></div>
      {!q.data?.length && <Empty />}
      {q.data?.map((n) => {
        const bookingId = n.data?.bookingId as string | undefined;
        const body = <><div className="font-medium">{n.title}</div><div className="text-sm text-slate-600 dark:text-slate-300">{n.body}</div><div className="mt-1 text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</div></>;
        return <div key={n.id} className={`card ${n.readAt ? 'opacity-60' : ''}`}>{bookingId ? <Link to={`/bookings/${bookingId}`}>{body}</Link> : body}</div>;
      })}
    </div>
  );
}
