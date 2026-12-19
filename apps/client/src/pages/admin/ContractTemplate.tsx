import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { fmtDateTime } from '../../lib/date';
import { ErrorBox, Spinner } from '../../components/ui';
import { Ico } from '../../components/Icon';
import { tr } from '../../lib/tr';

export default function ContractTemplate() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [lang, setLang] = useState<'en' | 'ar'>('en');
  const [html, setHtml] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const q = useQuery({ queryKey: ['templates', lang], queryFn: async () => (await api.get('/admin/contract-templates', { params: { language: lang } })).data });
  const active = q.data?.items.find((x: any) => x.active);
  useEffect(() => { if (active) setHtml(active.bodyHtml); }, [active?.id]);
  const create = useMutation({ mutationFn: () => api.post('/admin/contract-templates', { language: lang, bodyHtml: html }), onSuccess: () => { setErr(null); void qc.invalidateQueries({ queryKey: ['templates', lang] }); }, onError: setErr });
  const activate = useMutation({ mutationFn: (id: string) => api.post(`/admin/contract-templates/${id}/activate`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['templates', lang] }), onError: setErr });
  if (q.isLoading) return <Spinner />;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t('nav.contract')}</h1>
      <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"><Ico e="⚠" className="inline-block h-4 w-4 align-[-3px]" /> {t('admin.templateNotice')}{q.data?.notice && <div className="mt-1 text-xs">{q.data.notice}</div>}</div>
      <div className="flex gap-2"><button className={lang === 'en' ? 'btn-primary' : 'btn-ghost'} onClick={() => setLang('en')}>EN</button><button className={lang === 'ar' ? 'btn-primary' : 'btn-ghost'} onClick={() => setLang('ar')}>AR</button></div>
      {!!err && <ErrorBox error={err} />}
      <textarea aria-label={t('nav.contract')} className="input h-96 font-mono text-xs" dir={lang === 'ar' ? 'rtl' : 'ltr'} value={html} onChange={(e) => setHtml(e.target.value)} />
      <p className="text-xs text-slate-500">{q.data?.placeholders && Object.keys(q.data.placeholders).map((k) => `{{${k}}}`).join('  ')}</p>
      <button className="btn-primary" disabled={html.length < 100 || create.isPending} onClick={() => create.mutate()}>{t('common.save')} (new version)</button>
      <div className="space-y-2">
        {q.data?.items.map((v: any) => <div key={v.id} className="card flex items-center justify-between text-sm"><span>v{v.version} · {fmtDateTime(v.createdAt)} {v.active && <span className="badge bg-brand-100 text-brand-700">{tr("active")}</span>}</span><span className="flex gap-3"><button className="text-brand-600" onClick={() => setHtml(v.bodyHtml)}>{t('common.edit')}</button>{!v.active && <button className="text-brand-700" onClick={() => activate.mutate(v.id)}>{tr("Activate")}</button>}</span></div>)}
      </div>
    </div>
  );
}
