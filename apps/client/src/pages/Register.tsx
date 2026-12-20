import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { tr } from '../lib/tr';
import { cleanPhone } from '../lib/validation';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { useUi } from '../store/ui';
import { ErrorBox, Field } from '../components/ui';
import AuthShell, { IconInput } from '../components/AuthShell';
import { Ico } from '../components/Icon';

const strength = (p: string) => [p.length >= 8, /[A-Z]/.test(p) && /[a-z]/.test(p), /\d/.test(p), /[^A-Za-z0-9]/.test(p) || p.length >= 12].filter(Boolean).length;

export default function Register() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const lang = useUi((s) => s.lang);
  const setSession = useAuth((s) => s.setSession);
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [owner, setOwner] = useState(false);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const score = strength(f.password);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { fullName: f.fullName, password: f.password, role: owner ? 'RENTAL_OWNER' : 'CUSTOMER', locale: lang, ...(f.email && { email: f.email }), ...(f.phone && { phone: cleanPhone(f.phone) }) };
      const r = await api.post('/auth/register', body); setSession(r.data); nav('/', { replace: true });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const roles: [boolean, string, string, string][] = [[false, '🚗', t('auth.iRent', { defaultValue: 'I want to rent' }), t('auth.iRentSub', { defaultValue: 'Find and book cars' })], [true, '🏪', t('auth.iOwn', { defaultValue: 'I own a rental business' }), t('auth.iOwnSub', { defaultValue: 'List and manage my fleet' })]];

  return (
    <AuthShell
      title={t('auth.createAccount', { defaultValue: 'Create your account' })}
      subtitle={t('auth.createSub', { defaultValue: 'It takes less than a minute.' })}
      footer={<>{t('auth.haveAccount')} <Link className="font-semibold text-brand-600 hover:underline" to="/login">{t('nav.login')}</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        {!!err && <ErrorBox error={err} />}
        <div className="grid grid-cols-2 gap-3">
          {roles.map(([val, icon, title, sub]) => (
            <button type="button" key={title} onClick={() => setOwner(val)} className={`rounded-xl border-2 p-3 text-start transition ${owner === val ? 'border-brand-600 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-200 hover:border-brand-500 dark:border-slate-700'}`}>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600/10 text-brand-600"><Ico e={icon} className="h-5 w-5" /></div><div className="mt-1 text-sm font-semibold">{title}</div><div className="text-xs text-slate-600 dark:text-slate-300">{sub}</div>
            </button>
          ))}
        </div>
        <Field label={t('auth.fullName')}><IconInput icon="👤" value={f.fullName} onChange={set('fullName')} autoComplete="name" required /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.email')}><IconInput icon="✉️" type="email" value={f.email} onChange={set('email')} autoComplete="email" /></Field>
          <Field label={t('common.phone')}><IconInput icon="📱" value={f.phone} onChange={set('phone')} placeholder="+9627…" inputMode="tel" /></Field>
        </div>
        <Field label={t('auth.password')}>
          <IconInput icon="🔒" type={show ? 'text' : 'password'} minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" required
            trailing={<button type="button" onClick={() => setShow(!show)} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-600">{show ? t('auth.hide', { defaultValue: 'Hide' }) : t('auth.show', { defaultValue: 'Show' })}</button>} />
          <div className="mt-2 flex gap-1">{[1, 2, 3, 4].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= score ? (score <= 1 ? 'bg-red-500' : score <= 2 ? 'bg-amber-500' : 'bg-brand-600') : 'bg-slate-200 dark:bg-slate-700'}`} />)}</div>
        </Field>
        <p className="text-xs text-slate-500">{t('auth.needContact', { defaultValue: 'Add an email or a phone number (at least one).' })}{!owner && ` ${tr('To book a car you need both.')}`}</p>
        <button className="btn-primary h-12 w-full text-base" disabled={busy || (!f.email && !f.phone)}>{busy ? '…' : t('nav.register')}</button>
      </form>
    </AuthShell>
  );
}
