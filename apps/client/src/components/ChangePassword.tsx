import { FormEvent, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { tr } from '../lib/tr';
import { useAuth } from '../store/auth';
import { ErrorBox, Field, FormSection, Notice } from './ui';

/** Changes the signed-in user's password. Every other device is logged out; this one gets a fresh session. */
export default function ChangePassword() {
  const { t } = useTranslation();
  const setSession = useAuth((s) => s.setSession);
  const [f, setF] = useState({ current: '', password: '' });
  const save = useMutation({ mutationFn: async () => (await api.post('/users/me/password', f)).data, onSuccess: (s) => { setSession(s); setF({ current: '', password: '' }); } });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { if (save.isSuccess) save.reset(); setF({ ...f, [k]: e.target.value }); };
  return (
    <FormSection icon={<KeyRound className="h-4 w-4" />} title={tr('Change password')} hint={tr('Other devices will be logged out.')}>
      <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        {!!save.error && <ErrorBox error={save.error} />}
        {save.isSuccess && <Notice>{tr('Password changed')}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr('Current password')}><input className="input" type="password" autoComplete="current-password" value={f.current} onChange={set('current')} required /></Field>
          <Field label={tr('New password (8 characters or more)')}><input className="input" type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={set('password')} required /></Field>
        </div>
        <div className="flex justify-end"><button className="btn-primary" disabled={!f.current || f.password.length < 8 || save.isPending}>{save.isPending ? tr('Saving…') : t('common.save')}</button></div>
      </form>
    </FormSection>
  );
}
