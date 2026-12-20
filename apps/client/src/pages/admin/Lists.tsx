import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Field, Modal, Pager, PageHeader, RowMenu, SearchInput, StatusBadge, Table } from '../../components/ui';
import { fmtDateTime } from '../../lib/date';
import { tr, trEnum } from '../../lib/tr';

const dt = (s: string) => <bdi className="whitespace-nowrap">{fmtDateTime(s)}</bdi>;
const FILTERS: Record<string, string[]> = {
  stores: ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'],
  orders: ['PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'DISPUTED'],
  payments: ['PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CANCELLED'],
  disputes: ['OPEN', 'RESOLVED'],
};

export default function Lists() {
  const { section = 'stores' } = useParams();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [dispute, setDispute] = useState<any | null>(null);
  const [res, setRes] = useState({ resolution: '', outcome: 'COMPLETED', depositDeduction: '', refundAmount: '' });
  const known = ['stores', 'users', 'orders', 'payments', 'disputes', 'audit'];
  const path = known.includes(section) ? section : 'stores';
  const q = useQuery({ queryKey: ['admin', path, page, filter], queryFn: async () => (await api.get(`/admin/${path}`, { params: { page, pageSize: 20, ...(filter && { [path === 'users' ? 'q' : path === 'audit' ? 'entity' : 'status']: filter }) } })).data });
  const done = () => { setErr(null); void qc.invalidateQueries({ queryKey: ['admin', path] }); };
  const call = useMutation({ mutationFn: (v: { m: 'post' | 'patch'; url: string; body?: any }) => api[v.m](v.url, v.body), onSuccess: done, onError: setErr });
  const resolve = useMutation({
    mutationFn: () => api.post(`/admin/disputes/${dispute.id}/resolve`, { resolution: res.resolution, outcome: res.outcome, ...(res.depositDeduction && { depositDeduction: Number(res.depositDeduction) }), ...(res.refundAmount && { refundAmount: Number(res.refundAmount) }) }),
    onSuccess: () => { setDispute(null); done(); }, onError: setErr,
  });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [paying, setPaying] = useState<any | null>(null);
  const [fee, setFee] = useState({ amount: '', reference: '' });
  const payFee = useMutation({
    mutationFn: () => api.post(`/admin/stores/${paying.id}/fee-payment`, { amount: Number(fee.amount), reference: fee.reference }),
    onSuccess: () => { setPaying(null); done(); void qc.invalidateQueries({ queryKey: ['admin-w'] }); }, onError: (e) => { setPaying(null); setErr(e); },
  });
  const [deleting, setDeleting] = useState<any | null>(null);
  const remove = useMutation({ mutationFn: () => api.delete(`/admin/users/${deleting.id}`), onSuccess: done, onError: setErr, onSettled: () => setDeleting(null) });
  const [resetting, setResetting] = useState<any | null>(null);
  const [copied, setCopied] = useState(false);
  const resetPw = useMutation({ mutationFn: async () => (await api.post(`/admin/users/${resetting.id}/reset-password`)).data.password as string, onSuccess: done, onError: (e) => { setResetting(null); setErr(e); } });
  const reject = (id: string) => { setReason(''); setRejecting(id); };

  const cols: Record<string, { head: string; cell: (r: any) => React.ReactNode; sort?: (r: any) => string | number }[]> = {
    stores: [
      { head: t('common.name'), sort: (r) => r.name, cell: (r) => <b>{r.name}</b> }, { head: tr('Owner'), cell: (r) => <span>{r.owner.fullName} <bdi className="text-xs text-zinc-500">· {r.owner.email ?? r.owner.phone ?? ''}</bdi></span> }, { head: t('common.city'), cell: (r) => r.city },
      { head: t('nav.cars'), sort: (r) => r._count.cars, cell: (r) => <bdi>{r._count.cars}</bdi> },
      { head: tr('Owes'), sort: (r) => Number(r.platformDebt), cell: (r) => Number(r.platformDebt) > 0 ? <span className="whitespace-nowrap"><bdi className="tabular-nums">{Number(r.platformDebt).toFixed(3)}</bdi>{r.hiddenForFees && <span className="ms-1.5 rounded-md bg-red-500/10 px-1.5 py-0.5 text-[11px] font-medium text-red-600 dark:text-red-400">{tr('Hidden')}</span>}</span> : '—' },
      { head: t('common.status'), cell: (r) => <StatusBadge status={r.status} /> },
      { head: t('common.actions'), cell: (r) => <RowMenu items={[
        ...(Number(r.platformDebt) > 0 ? [{ label: tr('Record fee payment'), onClick: () => { setFee({ amount: String(Number(r.platformDebt)), reference: '' }); setPaying(r); } }] : []),
        ...(r.status !== 'APPROVED' ? [{ label: t('admin.approve'), onClick: () => call.mutate({ m: 'patch', url: `/admin/stores/${r.id}/status`, body: { status: 'APPROVED' } }) }] : []),
        ...(r.status === 'PENDING_APPROVAL' ? [{ label: t('admin.reject'), tone: 'danger' as const, onClick: () => reject(r.id) }] : []),
        ...(r.status === 'APPROVED' ? [{ label: t('admin.suspend'), tone: 'danger' as const, onClick: () => call.mutate({ m: 'patch', url: `/admin/stores/${r.id}/status`, body: { status: 'SUSPENDED', reason: 'Suspended by admin' } }) }] : []),
      ]} /> },
    ],
    users: [
      { head: t('common.name'), sort: (r) => r.fullName, cell: (r) => <b>{r.fullName}</b> }, { head: t('common.email'), cell: (r) => <bdi>{r.email ?? r.phone ?? ''}</bdi> }, { head: tr('Role'), cell: (r) => <span className="badge whitespace-nowrap">{trEnum(r.role)}</span> }, { head: t('nav.orders'), sort: (r) => r._count.bookings, cell: (r) => <bdi>{r._count.bookings}</bdi> },
      { head: t('common.status'), cell: (r) => <div><StatusBadge status={r.status} />{r.role === 'CUSTOMER' && r.identity !== 'VERIFIED' && <div className="mt-1 text-xs text-zinc-500">{r.identity === 'SUBMITTED' ? tr('ID and licence to review') : tr('No ID or licence yet')}</div>}</div> },
      { head: t('common.actions'), cell: (r) => <RowMenu items={[
        ...(r.role !== 'PLATFORM_ADMIN' ? [r.status === 'BLOCKED'
          ? { label: t('admin.unblock'), onClick: () => call.mutate({ m: 'patch', url: `/admin/users/${r.id}/status`, body: { status: 'ACTIVE' } }) }
          : { label: t('admin.block'), tone: 'danger' as const, onClick: () => call.mutate({ m: 'patch', url: `/admin/users/${r.id}/status`, body: { status: 'BLOCKED', reason: 'Blocked by admin' } }) }] : []),
        ...(r.role === 'CUSTOMER' && r.identity === 'SUBMITTED' ? [{ label: tr('Approve ID and licence'), onClick: () => call.mutate({ m: 'post', url: `/admin/users/${r.id}/verify` }) }] : []),
        ...(r.role !== 'PLATFORM_ADMIN' ? [
          { label: tr('Reset password'), onClick: () => { resetPw.reset(); setCopied(false); setResetting(r); } },
          { label: tr('Delete user'), tone: 'danger' as const, onClick: () => setDeleting(r) },
        ] : []),
      ]} /> },
    ],
    orders: [
      { head: tr('Ref'), sort: (r) => r.reference, cell: (r) => <Link className="font-medium text-brand-700 hover:underline dark:text-brand-500" to={`/bookings/${r.id}`}><bdi className="whitespace-nowrap">{r.reference}</bdi></Link> }, { head: t('nav.cars'), cell: (r) => `${r.car.brand} ${r.car.model}` }, { head: t('nav.store'), cell: (r) => r.store.name },
      { head: tr('Customer'), cell: (r) => r.customer.fullName }, { head: t('common.total'), sort: (r) => Number(r.priceBreakdown?.total ?? 0), cell: (r) => <bdi className="tabular-nums">{r.priceBreakdown ? Number(r.priceBreakdown.total).toFixed(3) : ''}</bdi> }, { head: t('common.status'), cell: (r) => <StatusBadge status={r.status} /> }, { head: t('common.from'), sort: (r) => r.startAt, cell: (r) => dt(r.startAt) },
    ],
    payments: [
      { head: tr('Ref'), cell: (r) => r.booking.reference }, { head: t('nav.store'), cell: (r) => r.booking.store.name }, { head: tr('Method'), cell: (r) => trEnum(r.method) }, { head: t('common.total'), sort: (r) => Number(r.amount), cell: (r) => <bdi className="tabular-nums">{Number(r.amount).toFixed(3)} {r.currency}</bdi> },
      { head: t('common.status'), cell: (r) => <StatusBadge status={r.status} /> }, { head: '', cell: (r) => (r.method === 'CLIQ' && r.status !== 'SUCCEEDED' && r.status !== 'CAPTURED' ? <button className="btn-ghost h-8 px-3 text-xs" onClick={() => call.mutate({ m: 'post', url: `/admin/payments/${r.id}/confirm-cliq` })}>{t('common.confirm')} CliQ</button> : null) },
    ],
    disputes: [
      { head: tr('Booking'), cell: (r) => r.booking?.reference ?? r.bookingId }, { head: tr('Reason'), cell: (r) => r.reason }, { head: t('common.status'), cell: (r) => <StatusBadge status={r.status} /> }, { head: t('common.from'), sort: (r) => r.createdAt, cell: (r) => dt(r.createdAt) },
      { head: '', cell: (r) => (r.status !== 'RESOLVED' ? <button className="btn-ghost h-8 px-3 text-xs" onClick={() => setDispute(r)}>{t('admin.resolve')}</button> : null) },
    ],
    audit: [
      { head: tr('When'), sort: (r) => r.createdAt, cell: (r) => dt(r.createdAt) }, { head: tr('Actor'), cell: (r) => r.actor?.fullName ?? '—' }, { head: tr('Action'), cell: (r) => <b>{trEnum(r.action)}</b> }, { head: tr('Entity'), cell: (r) => <span>{tr(r.entity)} <bdi className="font-mono text-xs text-zinc-500">{r.entityId ?? ''}</bdi></span> }, { head: tr('IP'), cell: (r) => <bdi className="text-xs text-zinc-500">{r.ip ?? ''}</bdi> },
    ],
  };
  return (
    <div className="space-y-4">
      <PageHeader title={t(`nav.${path}`)} actions={FILTERS[path]
        ? <select className="input w-44" aria-label={t('common.status')} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}><option value="">{tr('All statuses')}</option>{FILTERS[path]!.map((v) => <option key={v} value={v}>{t(`status.${v}`, { defaultValue: trEnum(v) })}</option>)}</select>
        : <SearchInput className="w-56" value={filter} onChange={(v) => { setFilter(v); setPage(1); }} placeholder={path === 'users' ? t('common.search') : tr('Filter')} />} />
      {!!err && <ErrorBox error={err} />}
      {!!q.error && <ErrorBox error={q.error} />}
      <Table loading={q.isLoading} rows={q.data ? (Array.isArray(q.data) ? q.data : q.data.items) : []} cols={cols[path]!} />
      {q.data && !Array.isArray(q.data) && <Pager page={page} total={q.data.total} pageSize={20} onPage={setPage} />}
      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title={t('admin.reject')}>
        <div className="space-y-3">
          <Field label={tr('Reason')}><textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <button className="btn-danger w-full" disabled={reason.trim().length < 3} onClick={() => { call.mutate({ m: 'patch', url: `/admin/stores/${rejecting}/status`, body: { status: 'REJECTED', reason } }); setRejecting(null); }}>{t('admin.reject')}</button>
        </div>
      </Modal>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title={tr('Delete user')}>
        <div className="space-y-4 text-sm">
          <p><b><bdi>{deleting?.fullName}</bdi></b> · <bdi>{deleting?.email ?? deleting?.phone}</bdi></p>
          <p>{tr('This cannot be undone. The account, personal data and ID photos are deleted, and the store and its cars are taken offline. Past bookings and contracts stay, without the account.')}</p>
          <button className="btn-danger w-full" disabled={remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? t('common.loading') : tr('Delete for good')}</button>
        </div>
      </Modal>
      <Modal open={!!resetting} onClose={() => setResetting(null)} title={tr('Reset password')}>
        <div className="space-y-4 text-sm">
          <p><b><bdi>{resetting?.fullName}</bdi></b> · <bdi>{resetting?.email ?? resetting?.phone}</bdi></p>
          {resetPw.data ? <>
            <p>{tr('Give this password to the user. It is shown only once.')}</p>
            <div dir="ltr" className="select-all rounded-lg bg-zinc-100 p-4 text-center font-mono text-lg dark:bg-zinc-800">{resetPw.data}</div>
            <button className="btn-primary w-full" onClick={() => void navigator.clipboard.writeText(resetPw.data).then(() => setCopied(true))}>{copied ? tr('Copied') : tr('Copy')}</button>
          </> : <>
            <p>{tr('A new password is created and the user is logged out everywhere.')}</p>
            <button className="btn-primary w-full" disabled={resetPw.isPending} onClick={() => resetPw.mutate()}>{resetPw.isPending ? t('common.loading') : tr('Create new password')}</button>
          </>}
        </div>
      </Modal>
      <Modal open={!!paying} onClose={() => setPaying(null)} title={tr('Record fee payment')}>
        <div className="space-y-3">
          <p className="text-sm">{tr('Confirm only after the money reached your account.')} <b>{paying?.name}</b></p>
          <Field label={tr('Amount (JOD)')}><input className="input" type="number" min={0.001} step="0.001" value={fee.amount} onChange={(e) => setFee({ ...fee, amount: e.target.value })} /></Field>
          <Field label={tr('Transfer reference')}><input className="input" value={fee.reference} onChange={(e) => setFee({ ...fee, reference: e.target.value })} /></Field>
          <button className="btn-primary w-full" disabled={!(Number(fee.amount) > 0) || fee.reference.trim().length < 2 || payFee.isPending} onClick={() => payFee.mutate()}>{t('common.confirm')}</button>
        </div>
      </Modal>
      <Modal open={!!dispute} onClose={() => setDispute(null)} title={t('admin.resolve')}>
        <div className="space-y-3">
          <p className="text-sm">{dispute?.reason}</p>
          <Field label={tr("Resolution")}><textarea className="input" rows={3} value={res.resolution} onChange={(e) => setRes({ ...res, resolution: e.target.value })} /></Field>
          <Field label={tr("Outcome")}><select className="input" value={res.outcome} onChange={(e) => setRes({ ...res, outcome: e.target.value })}>{['COMPLETED', 'CANCELLED'].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</select></Field>
          <Field label={`${t('common.deposit')} deduction`}><input className="input" type="number" step="0.001" value={res.depositDeduction} onChange={(e) => setRes({ ...res, depositDeduction: e.target.value })} /></Field>
          <Field label={`${t('admin.refund')} (JOD)`}><input className="input" type="number" step="0.001" value={res.refundAmount} onChange={(e) => setRes({ ...res, refundAmount: e.target.value })} /></Field>
          <button className="btn-primary w-full" disabled={res.resolution.length < 5} onClick={() => resolve.mutate()}>{t('common.confirm')}</button>
        </div>
      </Modal>
    </div>
  );
}
