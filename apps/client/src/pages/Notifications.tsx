import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Empty, ErrorBox, PageHeader, Skeleton } from '../components/ui';
import { Bell, CheckCheck } from 'lucide-react';
import { fmtDateTime } from '../lib/date';
import { tr } from '../lib/tr';

/** Booking updates are stored in English; in Arabic the translated title plus the reference says the same thing. */
const text = (n: { title: string; body: string }) => { const ref = /RG-[\w-]+/.exec(n.body)?.[0]; return ref && tr(n.title) !== n.title ? tr('Booking {{ref}}', { ref }) : n.body; };

export default function Notifications() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: async () => (await api.get('/notifications')).data as any[] });
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); void qc.invalidateQueries({ queryKey: ['unread'] }); } });
  if (q.isLoading) return <div className="mx-auto max-w-2xl space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>;
  if (q.error) return <ErrorBox error={q.error} />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={tr('Notifications')} actions={q.data?.some((n) => !n.readAt) && <button className="btn-ghost" disabled={readAll.isPending} onClick={() => readAll.mutate()}><CheckCheck className="h-4 w-4" />{tr('Mark all as read')}</button>} />
      <div className="card divide-y divide-zinc-100 overflow-hidden p-0 dark:divide-zinc-800">
        {!q.data?.length && <Empty title={tr('No notifications yet')} />}
        {q.data?.map((n) => {
          const bookingId = n.data?.bookingId as string | undefined;
          const body = <div className="flex items-start gap-3 p-4">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${n.readAt ? 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800' : 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-500'}`}><Bell className="h-4 w-4" /></span>
            <div dir="auto" className="min-w-0 flex-1 text-start"><div className={`text-sm ${n.readAt ? '' : 'font-semibold'}`}>{tr(n.title)}</div><div className="text-sm text-zinc-600 dark:text-zinc-400">{text(n)}</div><div className="mt-1 text-xs text-zinc-500"><bdi>{fmtDateTime(n.createdAt)}</bdi></div></div>
            {!n.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label={tr('Unread')} />}
          </div>;
          return bookingId ? <Link key={n.id} to={`/bookings/${bookingId}`} className="block transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40">{body}</Link> : <div key={n.id}>{body}</div>;
        })}
      </div>
    </div>
  );
}
