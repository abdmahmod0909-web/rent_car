import { FormEvent, useEffect, useState } from 'react';
import { IdCard, Mail, Moon, Phone, Settings, Sun, User } from 'lucide-react';
import FileInput from '../../components/FileInput';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { ErrorBox, Field, FieldError, FormSection, Notice, Skeleton } from '../../components/ui';
import ChangePassword from '../../components/ChangePassword';
import ContactVerify, { contactReady } from '../../components/ContactVerify';
import { Avatar } from '../../components/dash';
import { useUi } from '../../store/ui';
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
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      {!!err && <div className="sm:col-span-2"><ErrorBox error={err} /></div>}
      <div className="sm:col-span-2"><Field label={t('booking.idNumber')}><input className="input" value={f.nationalId} onChange={(e) => setF({ ...f, nationalId: e.target.value })} required minLength={5} /></Field></div>
      <div className="sm:col-span-2"><Field label={t('booking.idDoc')}><FileInput accept="image/*,application/pdf" required icon="🪪" onFiles={(f) => setIdFile(f[0] ?? null)} /></Field></div>
      <Field label={t('booking.licenseNumber')}><input className="input" value={f.licenseNumber} onChange={(e) => setF({ ...f, licenseNumber: e.target.value })} required minLength={3} /></Field>
      <Field label={t('booking.licenseExpiry')}><input className="input" type="date" value={f.licenseExpiry} onChange={(e) => setF({ ...f, licenseExpiry: e.target.value })} required /></Field>
      <div className="sm:col-span-2"><Field label={t('booking.licenseDoc')}><FileInput accept="image/*,application/pdf" required icon="🚘" onFiles={(f) => setLicFile(f[0] ?? null)} /></Field></div>
      <div className="flex justify-end sm:col-span-2"><button className="btn-primary" disabled={save.isPending}>{save.isPending ? tr('Saving…') : t('common.save')}</button></div>
    </form>
  );
}

const seg = (on: boolean) => `inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm ${on ? 'bg-brand-600 text-white' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'}`;

const Check = ({ ok, yes, no }: { ok: boolean; yes: string; no: string }) => (
  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30' : 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30'}`}>{ok ? yes : no}</span>
);

export default function Profile() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { lang, theme, setLang, setTheme } = useUi();
  const me = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/users/me')).data });
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => { if (me.data) setName(me.data.fullName ?? ''); }, [me.data]);
  const save = useMutation({
    mutationFn: async () => (await api.patch('/users/me', { fullName: name.trim() })).data,
    onSuccess: () => { setErr(null); setSaved(true); void qc.invalidateQueries({ queryKey: ['me'] }); },
    onError: setErr,
  });
  if (me.isLoading) return <div className="mx-auto max-w-3xl space-y-4"><Skeleton className="h-28 w-full" /><Skeleton className="h-48 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (me.error) return <ErrorBox error={me.error} />;
  const p = me.data.profile;
  const dirty = name.trim() !== (me.data.fullName ?? '');
  const nameErr = name.trim().length < 2 ? tr('Name must be at least 2 characters') : '';
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="card flex items-center gap-4 p-5">
        <Avatar name={me.data.fullName} className="!h-16 !w-16 !text-xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{me.data.fullName}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-500">
            {me.data.email && <span className="inline-flex min-w-0 items-center gap-1.5"><Mail className="h-3.5 w-3.5 shrink-0" /><bdi className="truncate">{me.data.email}</bdi></span>}
            {me.data.phone && <span className="inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 shrink-0" /><bdi>{me.data.phone}</bdi></span>}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Check ok={me.data.emailVerified} yes={tr('Email verified')} no={tr('Email not verified')} />
            <Check ok={!!p?.verified} yes={tr('ID and licence approved')} no={p ? tr('ID and licence under review') : tr('ID and licence missing')} />
          </div>
        </div>
      </header>

      <FormSection icon={<User className="h-4 w-4" />} title={tr('Personal information')} hint={tr('Your name as it appears on bookings and contracts.')}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setSaved(false); if (!nameErr) save.mutate(); }}>
          {!!err && <ErrorBox error={err} />}
          {saved && !dirty && <Notice>{tr('Changes saved')}</Notice>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label={tr('Full name')}><input className="input" value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} aria-invalid={dirty && !!nameErr} autoComplete="name" /></Field><FieldError>{dirty ? nameErr : ''}</FieldError></div>
            <Field label={t('common.email')}><input className="input opacity-70 rtl:text-right" dir="ltr" value={me.data.email ?? ''} disabled /></Field>
            <Field label={t('common.phone')}><input className="input opacity-70 rtl:text-right" dir="ltr" value={me.data.phone ?? ''} disabled /></Field>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" disabled={!dirty || save.isPending} onClick={() => { setName(me.data.fullName ?? ''); setErr(null); }}>{tr('Cancel')}</button>
            <button className="btn-primary" disabled={!dirty || !!nameErr || save.isPending}>{save.isPending ? tr('Saving…') : t('common.save')}</button>
          </div>
        </form>
      </FormSection>

      {me.data.role === 'CUSTOMER' && !contactReady(me.data) && <FormSection icon={<Mail className="h-4 w-4" />} title={tr('Phone and email')} hint={tr('Needed before you can book.')}><ContactVerify user={me.data} onChange={() => void qc.invalidateQueries({ queryKey: ['me'] })} /></FormSection>}

      <FormSection icon={<IdCard className="h-4 w-4" />} title={tr('Identity and driving licence')} hint={tr('Required once, before your first booking.')}>
        {p && <>
          <dl className="mb-4 grid gap-3 rounded-lg bg-zinc-50 p-4 text-sm dark:bg-zinc-950/60 sm:grid-cols-2">
            <div><dt className="text-xs text-zinc-500">{tr('ID')}</dt><dd className="font-medium"><bdi>{p.nationalIdMasked}</bdi></dd></div>
            <div><dt className="text-xs text-zinc-500">{tr('Licence')}</dt><dd className="font-medium"><bdi>{p.licenseNumberMasked}</bdi></dd></div>
          </dl>
          <p className="mb-4 text-xs text-zinc-500">{tr('Submit new details below to replace the ones on file.')}</p>
        </>}
        <ProfileForm onSaved={() => void qc.invalidateQueries({ queryKey: ['me'] })} />
      </FormSection>

      <ChangePassword />

      <FormSection icon={<Settings className="h-4 w-4" />} title={tr('Preferences')} hint={tr('Language and appearance on this device.')}>
        <div className="flex flex-wrap gap-6">
          <div><span className="label">{tr('Language')}</span>
            <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800" role="group" aria-label={tr('Language')}>
              {(['en', 'ar'] as const).map((l) => <button key={l} type="button" aria-pressed={lang === l} className={seg(lang === l)} onClick={() => setLang(l)}>{l === 'en' ? 'English' : 'العربية'}</button>)}
            </div></div>
          <div><span className="label">{tr('Theme')}</span>
            <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800" role="group" aria-label={tr('Theme')}>
              {(['light', 'dark'] as const).map((m) => <button key={m} type="button" aria-pressed={theme === m} className={seg(theme === m)} onClick={() => setTheme(m)}>{m === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{m === 'light' ? tr('Light') : tr('Dark')}</button>)}
            </div></div>
        </div>
      </FormSection>
    </div>
  );
}
