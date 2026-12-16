import { FormEvent, useState } from 'react';
import FileInput from '../../components/FileInput';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Field, Spinner } from '../../components/ui';
import { tr } from '../../lib/tr';

export function ProfileForm({ onSaved }: { onSaved?: () => void }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ nationalId: '', licenseNumber: '', licenseExpiry: '' });
  const [idFile, setIdFile] = useState<File | null>(null);
  const [licFile, setLicFile] = useState<File | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const save = useMutation({
    mutationFn: async () => {
      await api.put('/users/me/profile', { ...f, licenseExpiry: new Date(f.licenseExpiry).toISOString() });
      for (const [file, path] of [[idFile, 'id-document'], [licFile, 'license-document']] as const) {
        if (!file) continue;
        const fd = new FormData(); fd.append('file', file);
        await api.post(`/users/me/profile/${path}`, fd);
      }
    },
    onSuccess: () => { setErr(null); onSaved?.(); }, onError: setErr,
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <form onSubmit={submit} className="space-y-3">
      {!!err && <ErrorBox error={err} />}
      <Field label={t('booking.idNumber')}><input className="input" value={f.nationalId} onChange={(e) => setF({ ...f, nationalId: e.target.value })} required minLength={5} /></Field>
      <Field label={t('booking.idDoc')}><FileInput accept="image/*,application/pdf" required icon="🪪" onFiles={(f) => setIdFile(f[0] ?? null)} /></Field>
      <Field label={t('booking.licenseNumber')}><input className="input" value={f.licenseNumber} onChange={(e) => setF({ ...f, licenseNumber: e.target.value })} required minLength={3} /></Field>
      <Field label={t('booking.licenseExpiry')}><input className="input" type="date" value={f.licenseExpiry} onChange={(e) => setF({ ...f, licenseExpiry: e.target.value })} required /></Field>
      <Field label={t('booking.licenseDoc')}><FileInput accept="image/*,application/pdf" required icon="🚘" onFiles={(f) => setLicFile(f[0] ?? null)} /></Field>
      <button className="btn-primary" disabled={save.isPending}>{t('common.save')}</button>
    </form>
  );
}

export default function Profile() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/users/me')).data });
  if (me.isLoading) return <Spinner />;
  const p = me.data.profile;
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">{me.data.fullName}</h1>
      <p className="text-sm text-slate-500">{me.data.email} {me.data.phone}</p>
      {p && <div className="card space-y-1 text-sm"><div>{tr("ID")}: {p.nationalIdMasked}</div><div>{tr("Licence")}: {p.licenseNumberMasked}</div><div>{p.verified ? `✓ ${tr("Verified")}` : tr("Pending verification")}</div></div>}
      <div className="card"><ProfileForm onSaved={() => void qc.invalidateQueries({ queryKey: ['me'] })} /></div>
    </div>
  );
}
