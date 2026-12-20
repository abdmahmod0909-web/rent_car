import { useEffect, useState } from 'react';
import { ExternalLink, Files, FileText, LocateFixed, Mail, MapPin, Store, Truck } from 'lucide-react';
import ChangePassword from '../../components/ChangePassword';
import ContactVerify, { contactReady } from '../../components/ContactVerify';
import FileInput from '../../components/FileInput';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Field, FieldError, FormSection, MapView, Notice, Skeleton, StatusBadge } from '../../components/ui';
import { currentPosition } from '../../lib/platform';
import { tr, trEnum } from '../../lib/tr';
import { cleanPhone, latinDigits } from '../../lib/validation';

const blank = { name: '', description: '', phone: '', city: '', address: '', lat: '', lng: '', commercialRegNumber: '', taxEnabled: false, taxPercent: '0', allowCashOnPickup: false, contractSource: 'PLATFORM_DEFAULT', contractTemplateHtml: '' };

export default function StoreProfile() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-store'], queryFn: async () => (await api.get('/stores/me')).data, retry: false });
  const me = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/users/me')).data });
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
    name: f.name, description: f.description || undefined, phone: cleanPhone(f.phone), city: f.city, address: f.address, lat: Number(f.lat), lng: Number(f.lng),
    commercialRegNumber: f.commercialRegNumber, taxEnabled: f.taxEnabled, taxPercent: Number(f.taxPercent), allowCashOnPickup: f.allowCashOnPickup,
    contractSource: f.contractSource, ...(f.contractSource === 'STORE_TEMPLATE' && { contractTemplateHtml: f.contractTemplateHtml }),
  });
  const save = useMutation({
    mutationFn: async () => { exists ? await api.patch('/stores/me', body()) : await api.post('/stores', body()); },
    onSuccess: () => { setErr(null); setOk(true); void qc.invalidateQueries({ queryKey: ['my-store'] }); void qc.invalidateQueries({ queryKey: ['owner-dash'] }); }, onError: setErr,
  });
  const saveDelivery = useMutation({
    mutationFn: () => api.put('/stores/me/delivery', { enabled: dl.enabled, feeType: dl.feeType, fixedFee: dl.fixedFee === '' ? null : Number(dl.fixedFee), perKmFee: dl.perKmFee === '' ? null : Number(dl.perKmFee), maxRadiusKm: dl.maxRadiusKm === '' ? null : Number(dl.maxRadiusKm) }),
  });
  const upload = useMutation({
    mutationFn: async ({ path, file }: { path: string; file: File }) => { const fd = new FormData(); fd.append('file', file); if (path === 'documents') fd.append('type', 'COMMERCIAL_REGISTRATION'); return api.post(`/stores/me/${path}`, fd); },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-store'] }), onError: setErr,
  });
  if (q.isLoading) return <div className="mx-auto max-w-3xl space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /><Skeleton className="h-64 w-full" /></div>;
  const put = (v: object) => { setOk(false); setF((x: any) => ({ ...x, ...v })); };
  const set = (k: string) => (e: React.ChangeEvent<any>) => put({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const here = async () => { try { const p = await currentPosition(); put({ lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }); } catch (e) { setErr(e); } };
  const coord = (v: string, max: number) => v !== '' && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max;
  const latErr = f.lat !== '' && !coord(f.lat, 90) ? tr('Enter a number between -90 and 90') : '';
  const lngErr = f.lng !== '' && !coord(f.lng, 180) ? tr('Enter a number between -180 and 180') : '';
  const pinned = coord(f.lat, 90) && coord(f.lng, 180);
  const s = q.data;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="card flex items-center gap-4 p-5">
        {s?.logoUrl ? <img src={s.logoUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-800" /> : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800"><Store className="h-7 w-7" /></span>}
        <div className="min-w-0 flex-1"><h1 className="truncate text-xl font-bold">{exists ? s.name : t('owner.createStore')}</h1>{exists ? <div className="mt-1.5 flex flex-wrap items-center gap-2"><StatusBadge status={s.status} /><span className="text-sm text-zinc-500">{s.city}</span></div> : <p className="text-sm text-zinc-500">{tr('An admin reviews new stores before they go live.')}</p>}</div>
        {exists && <FileInput variant="button" accept="image/*" label={s.logoUrl ? tr('Change logo') : tr('Add logo')} busy={upload.isPending} resetAfter onFiles={(f) => f[0] && upload.mutate({ path: 'logo', file: f[0] })} />}
      </header>
      {exists && s.status === 'PENDING_APPROVAL' && <Notice tone="warn">{t('owner.pendingStore')}</Notice>}
      {s?.rejectionReason && <Notice tone="error">{s.rejectionReason}</Notice>}
      {me.data && !contactReady(me.data) && <FormSection icon={<Mail className="h-4 w-4" />} title={tr('Phone and email')} hint={tr('Verify your email so you can log in with an email code.')}><ContactVerify user={me.data} onChange={() => void qc.invalidateQueries({ queryKey: ['me'] })} /></FormSection>}

      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setOk(false); if (!latErr && !lngErr) save.mutate(); }}>
        <FormSection icon={<Store className="h-4 w-4" />} title={tr('Store information')} hint={tr('What customers see on your cars and bookings.')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('common.name')}><input className="input" value={f.name} onChange={set('name')} required /></Field>
            <Field label={tr('Commercial registration number')}><input className="input" value={f.commercialRegNumber} onChange={set('commercialRegNumber')} required /></Field>
            <div className="sm:col-span-2"><Field label={tr('Description')}><textarea className="input" dir="auto" rows={3} value={f.description} onChange={set('description')} /></Field></div>
          </div>
        </FormSection>

        <FormSection icon={<MapPin className="h-4 w-4" />} title={tr('Contact and location')} hint={tr('Customers use this to call you and find the pickup point.')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('common.phone')}><input className="input rtl:text-right" dir="ltr" type="tel" value={f.phone} onChange={set('phone')} required placeholder="+9626…" /></Field>
            <Field label={t('common.city')}><input className="input" value={f.city} onChange={set('city')} required /></Field>
            <div className="sm:col-span-2"><Field label={tr('Address')}><input className="input" value={f.address} onChange={set('address')} required /></Field></div>
            <div><Field label={tr('Latitude')}><input className="input" inputMode="decimal" value={f.lat} onChange={(e) => put({ lat: latinDigits(e.target.value) })} required aria-invalid={!!latErr} /></Field><FieldError>{latErr}</FieldError></div>
            <div><Field label={tr('Longitude')}><input className="input" inputMode="decimal" value={f.lng} onChange={(e) => put({ lng: latinDigits(e.target.value) })} required aria-invalid={!!lngErr} /></Field><FieldError>{lngErr}</FieldError></div>
            <div className="space-y-3 sm:col-span-2">
              <button type="button" className="btn-ghost" onClick={here}><LocateFixed className="h-4 w-4" />{tr('Use my current location')}</button>
              {pinned && <MapView key={`${f.lat},${f.lng}`} height={200} points={[{ id: 's', lat: Number(f.lat), lng: Number(f.lng), label: f.name }]} />}
            </div>
          </div>
        </FormSection>

        <FormSection icon={<FileText className="h-4 w-4" />} title={tr('Tax and contract')}>
          <div className="space-y-4">
            <Toggle checked={f.taxEnabled} onChange={(v) => put({ taxEnabled: v })} label={t('owner.taxEnabled')} />
            <div className="grid gap-4 sm:grid-cols-2">
              {f.taxEnabled && <Field label={t('owner.taxPercent')}><input className="input" type="number" min={0} max={100} step="0.01" value={f.taxPercent} onChange={set('taxPercent')} /></Field>}
              <Field label={t('owner.contractSource')}><select className="input" value={f.contractSource} onChange={set('contractSource')}><option value="PLATFORM_DEFAULT">{t('owner.useDefault')}</option><option value="STORE_TEMPLATE">{t('owner.useTemplate')}</option><option value="STORE_PDF">{t('owner.usePdf')}</option></select></Field>
            </div>
            {f.contractSource === 'STORE_TEMPLATE' && <Field label="HTML ({{customerName}}, {{carName}}, …)"><textarea className="input font-mono" dir="ltr" rows={8} value={f.contractTemplateHtml} onChange={set('contractTemplateHtml')} /></Field>}
            {exists && f.contractSource === 'STORE_PDF' && <Field label={t('owner.usePdf')}><FileInput accept="application/pdf" icon="📄" busy={upload.isPending} resetAfter onFiles={(f) => f[0] && upload.mutate({ path: 'contract-pdf', file: f[0] })} /></Field>}
          </div>
        </FormSection>

        {!!err && <ErrorBox error={err} />}
        {ok && <Notice>{tr('Changes saved')}</Notice>}
        <div className="flex justify-end"><button className="btn-primary h-11 w-full px-8 sm:w-auto" disabled={save.isPending}>{save.isPending ? tr('Saving…') : exists ? t('common.save') : t('owner.createStore')}</button></div>
      </form>

      {exists && <>
        <FormSection icon={<Files className="h-4 w-4" />} title={tr('Documents')} hint={tr('Commercial register / licence')}>
          <div className="space-y-3">
            <FileInput accept="image/*,application/pdf" icon="📑" busy={upload.isPending} resetAfter onFiles={(f) => f[0] && upload.mutate({ path: 'documents', file: f[0] })} />
            {s.documents.length > 0 && <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">{s.documents.map((d: any) => <li key={d.id}><a className="flex items-center gap-2 px-3 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/50" href={d.url} target="_blank" rel="noreferrer"><FileText className="h-4 w-4 text-zinc-400" />{trEnum(d.type)}<ExternalLink className="ms-auto h-3.5 w-3.5 text-zinc-400 rtl:-scale-x-100" /></a></li>)}</ul>}
          </div>
        </FormSection>
        <FormSection icon={<Truck className="h-4 w-4" />} title={t('nav.delivery')}>
          <div className="space-y-4">
            <Toggle checked={dl.enabled} onChange={(v) => setDl({ ...dl, enabled: v })} label={t('owner.deliveryEnabled')} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('owner.feeType')}><select className="input" value={dl.feeType} onChange={(e) => setDl({ ...dl, feeType: e.target.value })}><option value="FREE">{t('owner.free')}</option><option value="FIXED">{t('owner.fixed')}</option><option value="PER_KM">{t('owner.perKm')}</option></select></Field>
              {dl.feeType === 'FIXED' && <Field label={tr('JOD')}><input className="input" type="number" min={0} step="0.001" value={dl.fixedFee} onChange={(e) => setDl({ ...dl, fixedFee: e.target.value })} /></Field>}
              {dl.feeType === 'PER_KM' && <Field label={tr('JOD / km')}><input className="input" type="number" min={0} step="0.001" value={dl.perKmFee} onChange={(e) => setDl({ ...dl, perKmFee: e.target.value })} /></Field>}
              <Field label={t('owner.maxRadius')}><input className="input" type="number" min={0} value={dl.maxRadiusKm} onChange={(e) => setDl({ ...dl, maxRadiusKm: e.target.value })} /></Field>
            </div>
            {saveDelivery.isSuccess && <Notice>{tr('Changes saved')}</Notice>}
            {!!saveDelivery.error && <ErrorBox error={saveDelivery.error} />}
            <div className="flex justify-end"><button type="button" className="btn-primary" disabled={saveDelivery.isPending} onClick={() => saveDelivery.mutate()}>{saveDelivery.isPending ? tr('Saving…') : t('common.save')}</button></div>
          </div>
        </FormSection>
      </>}
      <ChangePassword />
    </div>
  );
}

/** Labelled on/off switch. */
function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 text-start text-sm font-medium">
      {label}
      <span className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? 'justify-end bg-brand-600' : 'justify-start bg-zinc-300 dark:bg-zinc-700'}`}><span className="h-5 w-5 rounded-full bg-white shadow" /></span>
    </button>
  );
}
