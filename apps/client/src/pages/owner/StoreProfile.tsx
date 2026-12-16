import { useEffect, useState } from 'react';
import { Ico } from '../../components/Icon';
import FileInput from '../../components/FileInput';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Field, Spinner, StatusBadge } from '../../components/ui';
import { tr } from '../../lib/tr';

const blank = { name: '', description: '', phone: '', city: '', address: '', lat: '', lng: '', commercialRegNumber: '', taxEnabled: false, taxPercent: '0', allowCashOnPickup: false, contractSource: 'PLATFORM_DEFAULT', contractTemplateHtml: '' };

export default function StoreProfile() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-store'], queryFn: async () => (await api.get('/stores/me')).data, retry: false });
  const exists = !!q.data;
  const [f, setF] = useState<any>(blank);
  const [dl, setDl] = useState<any>({ enabled: false, feeType: 'FREE', fixedFee: '', perKmFee: '', maxRadiusKm: '' });
  const [err, setErr] = useState<unknown>(null);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    const s = q.data;
    setF({ ...blank, ...s, description: s.description ?? '', lat: String(s.lat), lng: String(s.lng), taxPercent: String(Number(s.taxPercent)), contractTemplateHtml: s.contractTemplateHtml ?? '' });
    if (s.delivery) setDl({ enabled: s.delivery.enabled, feeType: s.delivery.feeType, fixedFee: s.delivery.fixedFee ?? '', perKmFee: s.delivery.perKmFee ?? '', maxRadiusKm: s.delivery.maxRadiusKm ?? '' });
  }, [q.data]);
  const body = () => ({
    name: f.name, description: f.description || undefined, phone: f.phone, city: f.city, address: f.address, lat: Number(f.lat), lng: Number(f.lng),
    commercialRegNumber: f.commercialRegNumber, taxEnabled: f.taxEnabled, taxPercent: Number(f.taxPercent), allowCashOnPickup: f.allowCashOnPickup,
    contractSource: f.contractSource, ...(f.contractSource === 'STORE_TEMPLATE' && { contractTemplateHtml: f.contractTemplateHtml }),
  });
  const save = useMutation({
    mutationFn: async () => { exists ? await api.patch('/stores/me', body()) : await api.post('/stores', body()); },
    onSuccess: () => { setErr(null); setOk(true); void qc.invalidateQueries({ queryKey: ['my-store'] }); void qc.invalidateQueries({ queryKey: ['owner-dash'] }); }, onError: setErr,
  });
  const saveDelivery = useMutation({
    mutationFn: () => api.put('/stores/me/delivery', { enabled: dl.enabled, feeType: dl.feeType, fixedFee: dl.fixedFee === '' ? null : Number(dl.fixedFee), perKmFee: dl.perKmFee === '' ? null : Number(dl.perKmFee), maxRadiusKm: dl.maxRadiusKm === '' ? null : Number(dl.maxRadiusKm) }),
    onSuccess: () => setErr(null), onError: setErr,
  });
  const upload = useMutation({
    mutationFn: async ({ path, file }: { path: string; file: File }) => { const fd = new FormData(); fd.append('file', file); if (path === 'documents') fd.append('type', 'COMMERCIAL_REGISTRATION'); return api.post(`/stores/me/${path}`, fd); },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-store'] }), onError: setErr,
  });
  if (q.isLoading) return <Spinner />;
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-3"><h1 className="text-xl font-bold">{exists ? t('nav.store') : t('owner.createStore')}</h1>{exists && <StatusBadge status={q.data.status} />}</div>
      {exists && q.data.status === 'PENDING_APPROVAL' && <div className="rounded-lg bg-amber-100 p-3 text-sm text-amber-800">{t('owner.pendingStore')}</div>}
      {q.data?.rejectionReason && <div className="rounded-lg bg-red-100 p-3 text-sm text-red-800">{q.data.rejectionReason}</div>}
      {!!err && <ErrorBox error={err} />}
      {ok && <div className="rounded-lg bg-brand-100 p-2 text-sm text-emerald-700"><Ico e="✓" className="h-4 w-4" /></div>}
      <form className="card grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setOk(false); save.mutate(); }}>
        <Field label={t('common.name')}><input className="input" value={f.name} onChange={set('name')} required /></Field>
        <Field label={t('common.phone')}><input className="input" value={f.phone} onChange={set('phone')} required placeholder="+9626…" /></Field>
        <Field label={t('common.city')}><input className="input" value={f.city} onChange={set('city')} required /></Field>
        <Field label="CR #"><input className="input" value={f.commercialRegNumber} onChange={set('commercialRegNumber')} required /></Field>
        <div className="sm:col-span-2"><Field label={tr("Address")}><input className="input" value={f.address} onChange={set('address')} required /></Field></div>
        <Field label={tr("Latitude")}><input className="input" value={f.lat} onChange={set('lat')} required /></Field>
        <Field label={tr("Longitude")}><input className="input" value={f.lng} onChange={set('lng')} required /></Field>
        <div className="sm:col-span-2"><Field label={tr("Description")}><textarea className="input" rows={3} value={f.description} onChange={set('description')} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.taxEnabled} onChange={set('taxEnabled')} />{t('owner.taxEnabled')}</label>
        {f.taxEnabled && <Field label={t('owner.taxPercent')}><input className="input" type="number" step="0.01" value={f.taxPercent} onChange={set('taxPercent')} /></Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.allowCashOnPickup} onChange={set('allowCashOnPickup')} />{t('owner.cashOnPickup')}</label>
        <Field label={t('owner.contractSource')}><select className="input" value={f.contractSource} onChange={set('contractSource')}><option value="PLATFORM_DEFAULT">{t('owner.useDefault')}</option><option value="STORE_TEMPLATE">{t('owner.useTemplate')}</option><option value="STORE_PDF">{t('owner.usePdf')}</option></select></Field>
        {f.contractSource === 'STORE_TEMPLATE' && <div className="sm:col-span-2"><Field label="HTML ({{customerName}}, {{carName}}, …)"><textarea className="input font-mono" rows={8} value={f.contractTemplateHtml} onChange={set('contractTemplateHtml')} /></Field></div>}
        <button className="btn-primary sm:col-span-2" disabled={save.isPending}>{t('common.save')}</button>
      </form>
      {exists && <>
        <div className="card space-y-3">
          <Field label={tr("Logo")}><FileInput accept="image/*" icon="🏷️" busy={upload.isPending} resetAfter onFiles={(f) => f[0] && upload.mutate({ path: 'logo', file: f[0] })} /></Field>
          <Field label={tr("Commercial register / licence")}><FileInput accept="image/*,application/pdf" icon="📑" busy={upload.isPending} resetAfter onFiles={(f) => f[0] && upload.mutate({ path: 'documents', file: f[0] })} /></Field>
          {f.contractSource === 'STORE_PDF' && <Field label={t('owner.usePdf')}><FileInput accept="application/pdf" icon="📄" busy={upload.isPending} resetAfter onFiles={(f) => f[0] && upload.mutate({ path: 'contract-pdf', file: f[0] })} /></Field>}
          <ul className="text-sm">{q.data.documents.map((d: any) => <li key={d.id}><a className="text-brand-600 underline" href={d.url} target="_blank" rel="noreferrer">{d.type}</a></li>)}</ul>
        </div>
        <div className="card grid gap-3 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">{t('nav.delivery')}</h3>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={dl.enabled} onChange={(e) => setDl({ ...dl, enabled: e.target.checked })} />{t('owner.deliveryEnabled')}</label>
          <Field label={t('owner.feeType')}><select className="input" value={dl.feeType} onChange={(e) => setDl({ ...dl, feeType: e.target.value })}><option value="FREE">{t('owner.free')}</option><option value="FIXED">{t('owner.fixed')}</option><option value="PER_KM">{t('owner.perKm')}</option></select></Field>
          {dl.feeType === 'FIXED' && <Field label={tr("JOD")}><input className="input" type="number" step="0.001" value={dl.fixedFee} onChange={(e) => setDl({ ...dl, fixedFee: e.target.value })} /></Field>}
          {dl.feeType === 'PER_KM' && <Field label={tr("JOD / km")}><input className="input" type="number" step="0.001" value={dl.perKmFee} onChange={(e) => setDl({ ...dl, perKmFee: e.target.value })} /></Field>}
          <Field label={t('owner.maxRadius')}><input className="input" type="number" value={dl.maxRadiusKm} onChange={(e) => setDl({ ...dl, maxRadiusKm: e.target.value })} /></Field>
          <button className="btn-primary sm:col-span-2" disabled={saveDelivery.isPending} onClick={() => saveDelivery.mutate()}>{t('common.save')}</button>
        </div>
      </>}
    </div>
  );
}
