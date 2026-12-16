import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import SidebarLayout, { NavGroup } from './SidebarLayout';
import { StatusBadge } from './ui';
import { tr } from '../lib/tr';

export default function OwnerLayout() {
  const { t } = useTranslation();
  const dash = useQuery({ queryKey: ['owner-dash'], queryFn: async () => (await api.get('/owner/dashboard')).data, retry: false, refetchInterval: 30_000 });
  const unread = useQuery({ queryKey: ['conversations-unread'], queryFn: async () => ((await api.get('/conversations')).data as any[]).reduce((s, c) => s + (c.unread ?? 0), 0), refetchInterval: 30_000 });
  const d = dash.data;
  const groups: NavGroup[] = [
    { title: tr('Overview'), items: [['/owner', '📊', t('nav.dashboard')], ['/owner/stats', '📈', tr('Statistics')]] },
    { title: tr('Business'), items: [['/owner/orders', '📋', t('nav.orders'), d?.pendingApprovals], ['/owner/cars', '🚗', t('nav.cars')], ['/owner/cars?tab=discounts', '🏷️', t('nav.discounts')], ['/owner/map', '🗺️', t('nav.map'), d?.activeRentals?.length]] },
    { title: tr('Customers'), items: [['/owner/chat', '💬', t('nav.messages'), unread.data]] },
    { title: tr('Settings'), items: [['/owner/store', '🏪', t('nav.store')]] },
  ];
  const header = d && (
    <div className="mb-4 rounded-xl bg-brand-50 p-3 dark:bg-slate-800">
      <div className="truncate font-bold">{d.store.name}</div>
      <div className="mt-1"><StatusBadge status={d.store.status === 'APPROVED' ? 'CONFIRMED' : d.store.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : 'CANCELLED'} /></div>
    </div>
  );
  return <SidebarLayout groups={groups} exact="/owner" header={header} />;
}
