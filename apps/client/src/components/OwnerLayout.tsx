import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import SidebarLayout, { NavGroup } from './SidebarLayout';
import { AlertTriangle, Info } from 'lucide-react';
import { fmtDateTime } from '../lib/date';
import { StatusBadge } from './ui';
import { tr } from '../lib/tr';

interface Fees { owed: number; limit: number; payBy: string | null; hidden: boolean; cliqAlias: string | null }

/** Shown on every owner page for as long as the store owes platform fees. */
function FeeBanner({ f, store }: { f: Fees; store: string }) {
  const tone = f.hidden ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200' : f.payBy ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200';
  const I = f.hidden || f.payBy ? AlertTriangle : Info;
  return (
    <div role={f.hidden ? 'alert' : 'status'} className={`mb-4 flex items-start gap-2.5 rounded-lg border p-3 text-sm ${tone}`}>
      <I className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        <p className="font-semibold">{tr('You owe the platform {{amount}} JOD in fees', { amount: f.owed.toFixed(3) })}</p>
        <p>{f.hidden ? tr('Your cars are hidden from customers until you pay.') : f.payBy ? tr('Pay before {{date}} or your cars will be hidden from customers.', { date: fmtDateTime(f.payBy) }) : tr('If it reaches {{limit}} JOD, you will have a few days to pay before your cars are hidden.', { limit: f.limit })}</p>
        <p>{f.cliqAlias ? tr('Pay by CliQ to {{alias}} and write your store name: {{store}}', { alias: f.cliqAlias, store }) : tr('Contact the platform to pay.')}</p>
      </div>
    </div>
  );
}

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
      <div className="mt-1"><StatusBadge status={d.store.status} /></div>
    </div>
  );
  return <SidebarLayout groups={groups} exact="/owner" header={header} banner={d?.fees?.owed > 0 && <FeeBanner f={d.fees} store={d.store.name} />} />;
}
