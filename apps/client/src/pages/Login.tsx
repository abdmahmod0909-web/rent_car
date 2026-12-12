import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, errMsg } from '../lib/api';
import { useAuth } from '../store/auth';
import { ErrorBox, Field } from '../components/ui';

export default function Login() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const setSession = useAuth((s) => s.setSession);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const r = await api.post('/auth/login', { identifier, password }); setSession(r.data); nav('/', { replace: true }); }
    catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="card mx-auto mt-8 max-w-sm space-y-3">
      <h1 className="text-xl font-bold">{t('nav.login')}</h1>
      {!!err && <ErrorBox error={err} />}
      <Field label={t('auth.identifier')}><input className="input" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required /></Field>
      <Field label={t('auth.password')}><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
      <button className="btn-primary w-full" disabled={busy}>{t('nav.login')}</button>
      <p className="text-center text-sm">{t('auth.noAccount')} <Link className="text-brand-600 underline" to="/register">{t('nav.register')}</Link></p>
    </form>
  );
}
