import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { tr } from '../lib/tr';
import { cleanPhone } from '../lib/validation';
import { ErrorBox, Field, Notice } from './ui';

export interface Contact { phone?: string | null; email?: string | null; emailVerified?: boolean; phoneVerified?: boolean }
/** What a customer needs before booking: a phone number for the store to call, and one confirmed contact. */
export const contactReady = (u: Contact) => !!u.phone && !!(u.emailVerified || u.phoneVerified);

/** Saves the phone number and confirms the email with a one-time code. */
export default function ContactVerify({ user, onChange }: { user: Contact; onChange: () => void }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user.email ?? '');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const verified = user.emailVerified || user.phoneVerified;
  const savePhone = useMutation({ mutationFn: () => api.patch('/users/me', { phone: cleanPhone(phone) }), onSuccess: onChange });
  const request = useMutation({
    mutationFn: async () => {
      const to = email.trim().toLowerCase();
      if (to !== user.email) await api.patch('/users/me', { email: to });
      await api.post('/users/me/email/request-code');
      return to;
    },
    onSuccess: (to) => { setSentTo(to); setCode(''); verify.reset(); onChange(); },
  });
  const verify = useMutation({ mutationFn: () => api.post('/users/me/email/verify', { code }), onSuccess: onChange });
  const err = savePhone.error ?? request.error ?? verify.error;
  return (
    <div className="space-y-4">
      {!!err && <ErrorBox error={err} />}
      {user.phone ? <Notice><bdi>{user.phone}</bdi></Notice> : (
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1"><Field label={t('common.phone')}><input className="input" dir="ltr" type="tel" inputMode="tel" autoComplete="tel" placeholder="+9627XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field></div>
          <button type="button" className="btn-primary" disabled={cleanPhone(phone).length < 8 || savePhone.isPending} onClick={() => savePhone.mutate()}>{t('common.save')}</button>
        </div>
      )}
      {verified ? <Notice><bdi>{user.emailVerified ? user.email : user.phone}</bdi> · {tr('Verified')}</Notice> : <>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1"><Field label={t('common.email')}><input className="input" dir="ltr" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field></div>
          <button type="button" className={sentTo ? 'btn-ghost' : 'btn-primary'} disabled={!/^\S+@\S+\.\S+$/.test(email.trim()) || request.isPending} onClick={() => request.mutate()}>{request.isPending ? t('common.loading') : sentTo ? tr('Send again') : tr('Send code')}</button>
        </div>
        {sentTo && <div className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{tr('We sent a 6-digit code to')} <bdi className="font-medium text-zinc-900 dark:text-zinc-100">{sentTo}</bdi>. {tr('Check your spam folder too.')}</p>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1"><Field label={tr('Verification code')}><input className="input text-center font-mono tracking-[0.3em]" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field></div>
            <button type="button" className="btn-primary" disabled={code.length !== 6 || verify.isPending} onClick={() => verify.mutate()}>{t('common.confirm')}</button>
          </div>
        </div>}
      </>}
    </div>
  );
}
