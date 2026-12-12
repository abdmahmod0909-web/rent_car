import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useAuth } from '../store/auth';
import { useUi } from '../store/ui';
import { ErrorBox, Field } from '../components/ui';

export default function Register() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const lang = useUi((s) => s.lang);
  const setSession = useAuth((s) => s.setSession);
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '', owner: false });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { fullName: f.fullName, password: f.password, role: f.owner ? 'RENTAL_OWNER' : 'CUSTOMER', locale: lang, ...(f.email && { email: f.email }), ...(f.phone && { phone: f.phone }) };
      const r = await api.post('/auth/register', body); setSession(r.data); nav('/', { replace: true });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={submit} className="card mx-auto mt-8 max-w-sm space-y-3">
      <h1 className="text-xl font-bold">{t('nav.register')}</h1>
      {!!err && <ErrorBox error={err} />}
      <Field label={t('auth.fullName')}><input className="input" value={f.fullName} onChange={set('fullName')} required /></Field>
      <Field label={t('common.email')}><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
      <Field label={t('common.phone')}><input className="input" value={f.phone} onChange={set('phone')} placeholder="+9627XXXXXXXX" /></Field>
      <Field label={t('auth.password')}><input className="input" type="password" minLength={8} value={f.password} onChange={set('password')} required autoComplete="new-password" /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.owner} onChange={(e) => setF({ ...f, owner: e.target.checked })} />{t('auth.iAmOwner')}</label>
      <button className="btn-primary w-full" disabled={busy}>{t('nav.register')}</button>
      <p className="text-center text-sm">{t('auth.haveAccount')} <Link className="text-brand-600 underline" to="/login">{t('nav.login')}</Link></p>
    </form>
  );
}
