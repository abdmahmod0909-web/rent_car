import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Field, FormSection, Notice, PageHeader, Spinner, StatusBadge, Table } from '../../components/ui';
import ChangePassword from '../../components/ChangePassword';
import { tr } from '../../lib/tr';

export default function Settings() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['admin-settings'], queryFn: async () => (await api.get('/admin/settings')).data });
  const areas = useQuery({ queryKey: ['admin-areas'], queryFn: async () => (await api.get('/admin/areas')).data as any[] });
  const [f, setF] = useState({ nameEn: '', nameAr: '', lat: '', lng: '', radiusKm: '' });
  const [geo, setGeo] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const add = useMutation({
    mutationFn: async (): Promise<unknown> => {
      const base = { nameEn: f.nameEn, nameAr: f.nameAr, active: true };
      if (geo.trim()) return api.post('/admin/areas', { ...base, type: 'CITY', polygon: JSON.parse(geo) });
      return api.post('/admin/areas', { ...base, type: 'RADIUS', centerLat: Number(f.lat), centerLng: Number(f.lng), radiusKm: Number(f.radiusKm) });
    },
    onSuccess: () => { setErr(null); setGeo(''); void qc.invalidateQueries({ queryKey: ['admin-areas'] }); }, onError: setErr,
  });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/admin/areas/${id}`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-areas'] }), onError: setErr });
  if (settings.isLoading) return <Spinner />;
  return (
    <div className="space-y-5">
      <PageHeader title={t('nav.settings')} />
      <ChangePassword />
      <FormSection title={tr('Platform configuration')} hint={tr('Platform fee, tracking interval and retention are set via server environment variables.')}>
        <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
          {Object.entries(settings.data as Record<string, unknown>).filter(([k]) => !['note', 'legalNotice'].includes(k)).map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 border-b border-zinc-100 py-2.5 dark:border-zinc-800"><dt className="text-zinc-500">{tr(`cfg.${k}`) === `cfg.${k}` ? k.replace(/([A-Z])/g, ' $1').replace(/^./, (x) => x.toUpperCase()) : tr(`cfg.${k}`)}</dt><dd className="min-w-0 break-words text-end font-medium"><bdi>{Array.isArray(v) ? v.join(', ') : v == null ? '—' : String(v)}</bdi></dd></div>
          ))}
        </dl>
      </FormSection>
      {(settings.data as any)?.legalNotice && <Notice tone="warn">{tr((settings.data as any).legalNotice)}</Notice>}
      <h2 className="text-lg font-semibold">{t('admin.areas')}</h2>
      {!!err && <ErrorBox error={err} />}
      <Table rows={areas.data ?? []} cols={[
        { head: tr('EN'), cell: (a) => a.nameEn }, { head: tr('AR'), cell: (a) => a.nameAr }, { head: tr('Type'), cell: (a) => tr(a.type) }, { head: tr('Active'), cell: (a) => <StatusBadge status={a.active ? 'ACTIVE' : 'CANCELLED'} /> },
        { head: '', cell: (a) => <button className="btn-ghost h-8 px-3 text-xs !text-red-600 dark:!text-red-400" onClick={() => del.mutate(a.id)}>{t('common.delete')}</button> },
      ]} />
      <div className="card grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={tr("Name EN")}><input className="input" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={tr("Name AR")}><input className="input" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} /></Field>
        <Field label={tr("Center lat")}><input className="input" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></Field>
        <Field label={tr("Center lng")}><input className="input" value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} /></Field>
        <Field label={tr("Radius km")}><input className="input" value={f.radiusKm} onChange={(e) => setF({ ...f, radiusKm: e.target.value })} /></Field>
        <div className="col-span-2 sm:col-span-4"><Field label={tr("…or GeoJSON Polygon (city boundary)")}><textarea className="input font-mono text-xs" rows={3} value={geo} onChange={(e) => setGeo(e.target.value)} placeholder='{"type":"Polygon","coordinates":[[[lng,lat],…]]}' /></Field></div>
        <button className="btn-primary col-span-2 sm:col-span-4" disabled={!f.nameEn || !f.nameAr || add.isPending} onClick={() => add.mutate()}>{t('common.add')}</button>
      </div>
    </div>
  );
}
