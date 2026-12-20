import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { ErrorBox, Field } from '../components/ui';
import { ArrowForward } from '../components/Icon';
import AuthShell, { IconInput } from '../components/AuthShell';
import { tr } from '../lib/tr';

export default function Login() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const setSession = useAuth((s) => s.setSession);
  const [mode, setMode] = useState<'password' | 'code' | 'forgot'>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(null); try { await fn(); } catch (x) { setErr(x); } finally { setBusy(false); } };
  const done = (r: any) => { setSession(r.data); nav('/', { replace: true }); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (mode === 'password') return done(await api.post('/auth/login', { identifier, password }));
      if (!sent) { await api.post(mode === 'forgot' ? '/auth/password/forgot' : '/auth/email-code/request', { email }); setSent(true); return; }
      if (mode === 'forgot') return done(await api.post('/auth/password/reset', { email, code, password }));
      done(await api.post('/auth/email-code/verify', { email, code }));
    });
  };
  const go = (m: typeof mode) => { setMode(m); setErr(null); setSent(false); setCode(''); setPassword(''); };
  const fill = (i: string, p: string) => { setMode('password'); setIdentifier(i); setPassword(p); };

  return (
    <AuthShell
      title={mode === 'forgot' ? tr('Reset your password') : t('auth.welcome', { defaultValue: 'Welcome back' })}
      subtitle={mode === 'forgot' ? tr('We will email you a code to choose a new password.') : t('auth.welcomeSub', { defaultValue: 'Log in to book cars, manage rentals and chat with stores.' })}
      footer={<>{t('auth.noAccount')} <Link className="font-semibold text-brand-600 hover:underline" to="/register">{t('nav.register')}</Link></>}
    >
      {mode !== 'forgot' && <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm dark:bg-slate-800">
        {(['password', 'code'] as const).map((m) => (
          <button key={m} type="button" onClick={() => go(m)} className={`rounded-lg py-2 font-medium transition ${mode === m ? 'bg-white text-brand-700 shadow dark:bg-slate-700 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}>
            {m === 'password' ? t('auth.tabPassword', { defaultValue: 'Password' }) : t('auth.tabCode', { defaultValue: 'Email code' })}
          </button>
        ))}
      </div>}

      <form onSubmit={submit} className="space-y-4">
        {!!err && <ErrorBox error={err} />}
        {mode === 'password' ? (
          <>
            <Field label={t('auth.identifier')}><IconInput icon="✉️" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required /></Field>
            <Field label={t('auth.password')}>
              <IconInput icon="🔒" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required
                trailing={<button type="button" onClick={() => setShow(!show)} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-600" aria-label={tr("toggle password")}>{show ? t('auth.hide', { defaultValue: 'Hide' }) : t('auth.show', { defaultValue: 'Show' })}</button>} />
            </Field>
            <button type="button" className="text-sm font-medium text-brand-600 hover:underline" onClick={() => { go('forgot'); if (identifier.includes('@')) setEmail(identifier.trim()); }}>{tr('Forgot your password?')}</button>
          </>
        ) : (
          <>
            <Field label={t('common.email')}><IconInput icon="✉️" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" disabled={sent} required /></Field>
            <p className="text-xs text-slate-500">{sent ? tr('We sent a code to your email. Check your spam folder too.') : mode === 'forgot' ? '' : tr('Works for accounts with a verified email.')}</p>
            {sent && (
              <Field label={t('auth.code', { defaultValue: '6-digit code' })}>
                <IconInput icon="🔑" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus />
                <button type="button" className="mt-1 text-xs text-brand-600" onClick={() => { setSent(false); setCode(''); }}>{t('auth.changeEmail', { defaultValue: 'Use a different email' })}</button>
              </Field>
            )}
            {sent && mode === 'forgot' && <Field label={tr('New password (8 characters or more)')}><IconInput icon="🔒" type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required /></Field>}
          </>
        )}
        <button className="btn-primary h-12 w-full text-base" disabled={busy}>
          {busy ? '…' : <>{mode === 'password' ? t('nav.login') : sent && mode === 'forgot' ? tr('Save and log in') : sent ? t('auth.verify', { defaultValue: 'Verify & log in' }) : t('auth.sendCode', { defaultValue: 'Send code' })}<ArrowForward className="h-4 w-4" /></>}
        </button>
        {mode === 'forgot' && <button type="button" className="w-full text-center text-sm font-medium text-brand-600 hover:underline" onClick={() => go('password')}>{tr('Back to login')}</button>}
      </form>

      {import.meta.env.DEV && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-600">
          <div className="mb-2 font-semibold">{tr("Demo accounts (dev only)")}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="badge" onClick={() => fill('customer@rentgo.local', 'Demo12345!')}>{tr("Customer")}</button>
            <button type="button" className="badge" onClick={() => fill('owner@rentgo.local', 'Demo12345!')}>{tr("Owner")}</button>
            <button type="button" className="badge" onClick={() => fill('admin@rentgo.local', 'Admin12345!')}>{tr("Admin")}</button>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
