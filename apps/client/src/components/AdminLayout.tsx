import SidebarLayout, { NavGroup } from './SidebarLayout';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { tr } from '../lib/tr';

/** Counts for sidebar badges, shared with the dashboard widgets (same query keys → one request). */
export function useAdminCounts() {
  const overview = useQuery({ queryKey: ['admin-overview'], queryFn: async () => (await api.get('/admin/overview')).data, refetchInterval: 60_000 });
  const disputes = useQuery({ queryKey: ['admin-count', 'disputes'], queryFn: async () => { const d = (await api.get('/admin/disputes', { params: { status: 'OPEN', pageSize: 100 } })).data; return (Array.isArray(d) ? d.length : d.total) as number; }, refetchInterval: 60_000 });
  const cliq = useQuery({ queryKey: ['admin-count', 'cliq'], queryFn: async () => (await api.get('/admin/payments', { params: { method: 'CLIQ', status: 'PENDING', pageSize: 1 } })).data.total as number, refetchInterval: 60_000 });
  return { stores: (overview.data?.pendingStores as number) ?? 0, disputes: disputes.data ?? 0, cliq: cliq.data ?? 0, overview };
}

export default function AdminLayout() {
  const { t } = useTranslation();
  const c = useAdminCounts();
  const groups: NavGroup[] = [
    { title: tr('Overview'), items: [['/admin', '📊', t('nav.dashboard')]] },
    { title: tr('Marketplace'), items: [['/admin/stores', '🏪', t('nav.stores'), c.stores], ['/admin/users', '👥', t('nav.users')], ['/admin/orders', '📋', t('nav.orders')], ['/admin/disputes', '⚖️', t('nav.disputes'), c.disputes]] },
    { title: tr('Finance'), items: [['/admin/payments', '💳', t('nav.payments'), c.cliq]] },
    { title: tr('Platform'), items: [['/admin/contract', '📝', t('nav.contract')], ['/admin/app-updates', '📱', tr('App updates')], ['/admin/settings', '⚙️', t('nav.settings')], ['/admin/audit', '🧾', t('nav.audit')]] },
  ];
  return <SidebarLayout groups={groups} exact="/admin" />;
}
