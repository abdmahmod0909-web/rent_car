import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { tr } from '../lib/tr';
import { useAuth } from '../store/auth';
import { ErrorBox, Field, Notice } from './ui';

/** Confirms the account's phone with a one-time code. Verifying returns a fresh session, which replaces the current one. */
export default function PhoneVerify({ user, onVerified }: { user: { phone?: string | null; phoneVerified?: boolean }; onVerified: () => void }) {
  const { t } = useTranslation();
  const setSession = useAuth((s) => s.setSession);
  const [code, setCode] = useState('');
  const request = useMutation({ mutationFn: () => api.post('/auth/otp/request', { phone: user.phone }) });
  const verify = useMutation({
    mutationFn: async () => (await api.post('/auth/otp/verify', { phone: user.phone, code })).data,
    onSuccess: (s) => { setSession(s); onVerified(); },
  });
  if (user.phoneVerified) return <Notice><bdi>{user.phone}</bdi> · {tr('Verified')}</Notice>;
  if (!user.phone) return <Notice tone="warn">{tr('This account has no phone number. Stores need one to reach you, so booking requires an account registered with a phone.')}</Notice>;
  const err = verify.error ?? request.error;
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{tr('We send a 6-digit code to')} <bdi className="font-medium text-zinc-900 dark:text-zinc-100">{user.phone}</bdi></p>
      {!!err && <ErrorBox error={err} />}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><Field label={tr('Verification code')}><input className="input text-center font-mono tracking-[0.3em]" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field></div>
        <button type="button" className="btn-primary" disabled={code.length !== 6 || verify.isPending} onClick={() => verify.mutate()}>{t('common.confirm')}</button>
      </div>
      <button type="button" className="text-sm font-medium text-brand-600 hover:underline disabled:opacity-50" disabled={request.isPending} onClick={() => request.mutate()}>{request.isSuccess ? tr('Code sent. Send again') : tr('Send code')}</button>
    </div>
  );
}
