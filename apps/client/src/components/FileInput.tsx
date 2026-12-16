import { DragEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ico } from './Icon';
import { tr } from '../lib/tr';

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const matches = (f: File, accept?: string) => {
  if (!accept) return true;
  return accept.split(',').map((a) => a.trim().toLowerCase()).some((a) => (a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? f.type.startsWith(a.slice(0, -1)) : f.type === a));
};

interface Props {
  accept?: string;
  multiple?: boolean;
  required?: boolean;
  onFiles: (files: File[]) => void;
  /** 'zone' = drag & drop area with previews (default). 'button' = compact styled button. 'icon' = round attach icon (chat). */
  variant?: 'zone' | 'button' | 'icon';
  hint?: string;
  icon?: ReactNode;
  label?: string;
  busy?: boolean;
  /** Clear the selection after reporting it (for "upload immediately" fields like chat). */
  resetAfter?: boolean;
}

/** Styled replacement for the browser's "Choose file" input. */
export default function FileInput({ accept, multiple, required, onFiles, variant = 'zone', hint, icon, label, busy, resetAfter }: Props) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const previews = useMemo(() => files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  const take = (list: FileList | File[] | null) => {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    const ok = picked.filter((f) => matches(f, accept));
    setError(ok.length < picked.length ? t('common.fileTypeRejected', { defaultValue: 'Unsupported file type' }) : '');
    if (!ok.length) return;
    const next = multiple ? [...files, ...ok] : [ok[0]!];
    onFiles(next);
    setFiles(resetAfter ? [] : next);
    if (input.current) input.current.value = '';
  };
  const remove = (i: number) => { const next = files.filter((_, k) => k !== i); setFiles(next); onFiles(next); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files); };

  const hidden = (
    <input ref={input} type="file" aria-label={label ?? tr('Attach')} accept={accept} multiple={multiple} className="pointer-events-none absolute h-px w-px opacity-0" tabIndex={-1} onClick={(e) => e.stopPropagation()}
      required={required && files.length === 0} onChange={(e) => take(e.target.files)} />
  );

  if (variant === 'icon') {
    return (
      <span className="relative shrink-0"><button type="button" disabled={busy} onClick={() => input.current?.click()} aria-label={label ?? tr('Attach')}
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-lg text-brand-700 transition hover:bg-brand-500 hover:text-white disabled:opacity-50 dark:bg-brand-900 dark:text-brand-100">
        {typeof icon === 'string' || !icon ? <Ico e={(icon as string) ?? '📎'} className="h-4 w-4" /> : icon}
      </button>{hidden}</span>
    );
  }
  if (variant === 'button') {
    return (
      <div className="relative inline-block">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="btn-ghost"><Ico e="⬆️" className="h-4 w-4" /> {busy ? t('common.loading') : label ?? t('common.upload', { defaultValue: 'Upload' })}</button>
        {hidden}
        {files[0] && <span className="ms-2 text-xs text-slate-500">{files[0].name}</span>}
      </div>
    );
  }

  return (
    <div className="relative">
      <div
        role="button" tabIndex={0}
        onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
        className={`relative flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-5 text-center transition ${drag ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30' : 'border-slate-300 bg-slate-50 hover:border-brand-500 hover:bg-brand-50 dark:border-slate-600 dark:bg-slate-800/50 dark:hover:bg-brand-900/20'} ${busy ? 'opacity-60' : ''}`}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 text-white">{typeof icon === 'string' || !icon ? <Ico e={(icon as string) ?? '⬆️'} className="h-5 w-5" /> : icon}</span>
        <span className="text-sm font-semibold"><span className="text-brand-600">{t('common.clickToUpload', { defaultValue: 'Click to upload' })}</span> {t('common.orDrag', { defaultValue: 'or drag & drop' })}</span>
        <span className="text-xs text-slate-500">{hint ?? (accept ?? '').split(',').filter(Boolean).map((a) => (a.trim().startsWith('image/') ? tr('Images') : a.trim().replace(/^.*[/.]/, '').toUpperCase())).join(' · ')}</span>
      </div>
      {hidden}
      {!!error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {files.length > 0 && (
        <ul className="mt-2 space-y-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-800">
              {previews[i] ? <img src={previews[i]!} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-brand-100 text-brand-700 dark:bg-brand-500/15"><Ico e="📄" className="h-5 w-5" /></span>}
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{f.name}</div><div className="text-xs text-slate-500">{size(f.size)}</div></div>
              <button type="button" onClick={(e) => { e.stopPropagation(); remove(i); }} className="rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={tr("remove")}><Ico e="✕" className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
