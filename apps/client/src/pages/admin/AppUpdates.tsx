import { useState } from 'react';
import FileInput from '../../components/FileInput';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { fmtDateTime } from '../../lib/date';
import { ErrorBox, Field, Spinner, Table } from '../../components/ui';
import { tr } from '../../lib/tr';

export default function AppUpdates() {
  const qc = useQueryClient();
  const [f, setF] = useState({ version: '', platform: 'all', minNativeVersion: '0.0.0', notes: '' });
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const q = useQuery({ queryKey: ['bundles'], queryFn: async () => (await api.get('/admin/app-bundles')).data as any[] });
  const publish = useMutation({
    mutationFn: async () => { const fd = new FormData(); Object.entries(f).forEach(([k, v]) => v && fd.append(k, v)); fd.append('file', file!); return api.post('/admin/app-bundles', fd); },
    onSuccess: () => { setErr(null); setFile(null); void qc.invalidateQueries({ queryKey: ['bundles'] }); }, onError: setErr,
  });
  const toggle = useMutation({ mutationFn: (v: { id: string; active: boolean }) => api.patch(`/admin/app-bundles/${v.id}`, { active: v.active }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['bundles'] }), onError: setErr });
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">{tr("App updates (OTA)")}</h1>
      <p className="rounded-lg bg-brand-50 p-3 text-sm dark:bg-brand-900/40">{tr("Publish a zipped web build")} (<code>pnpm --filter @rentgo/client ota:bundle</code>). {tr("Installed apps download it on next launch and switch automatically; a broken bundle rolls back by itself. OTA only changes web code — anything needing new native code or permissions needs a store release (use “min native version”). Deactivate a release to stop it reaching more devices.")}</p>
      {!!err && <ErrorBox error={err} />}
      <div className="card grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={tr("Version (x.y.z)")}><input className="input" value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} placeholder="1.0.1" /></Field>
        <Field label={tr("Platform")}><select className="input" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}><option value="all">{tr("All")}</option><option value="android">Android</option><option value="ios">iOS</option></select></Field>
        <Field label={tr("Min native version")}><input className="input" value={f.minNativeVersion} onChange={(e) => setF({ ...f, minNativeVersion: e.target.value })} /></Field>
        <Field label={tr("Zip")}><FileInput accept=".zip,application/zip" icon="📦" hint={tr("Zip of dist/ (index.html at the root)")} onFiles={(f) => setFile(f[0] ?? null)} /></Field>
        <div className="col-span-2 sm:col-span-4"><Field label={tr("Notes")}><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>
        <button className="btn-primary col-span-2 sm:col-span-4" disabled={!file || !/^\d+\.\d+\.\d+$/.test(f.version) || publish.isPending} onClick={() => publish.mutate()}>{tr("Publish")}</button>
      </div>
      {q.isLoading ? <Spinner /> : <Table rows={q.data ?? []} cols={[
        { head: tr('Version'), cell: (b) => <b>{b.version}</b> }, { head: tr('Platform'), cell: (b) => b.platform }, { head: tr('Min native'), cell: (b) => b.minNativeVersion },
        { head: tr('Size'), cell: (b) => `${(b.sizeBytes / 1024 / 1024).toFixed(2)} MB` }, { head: tr('Date'), cell: (b) => fmtDateTime(b.createdAt) }, { head: tr('Notes'), cell: (b) => b.notes ?? '' },
        { head: tr('Status'), cell: (b) => <button className={b.active ? 'text-brand-700' : 'text-slate-500'} onClick={() => toggle.mutate({ id: b.id, active: !b.active })}>{b.active ? 'Active — deactivate' : 'Inactive — activate'}</button> },
      ]} />}
    </div>
  );
}
