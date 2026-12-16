import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
import { ArrowForward, ChevronBack, ChevronForward } from './Icon';
import { locale } from '../lib/date';
import { tr } from '../lib/tr';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TIMES = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

/**
 * Pickup/return picker: one calendar for the range plus a time for each end.
 * Values use the same local `YYYY-MM-DDTHH:mm` strings as <input type="datetime-local">.
 */
export default function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const { t, i18n } = useTranslation();
  const loc = locale();
  const [fd, ft] = [from.slice(0, 10), from.slice(11, 16) || '10:00'];
  const [td, tt] = [to.slice(0, 10), to.slice(11, 16) || '10:00'];
  const [month, setMonth] = useState(() => { const d = fd ? new Date(`${fd}T00:00`) : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const today = key(new Date());
  const start = new Date(month); start.setDate(1 - month.getDay());
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const atStart = key(month).slice(0, 7) <= today.slice(0, 7);
  const move = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  // First tap sets pickup, second sets return; tapping again (or an earlier day) restarts the range.
  const pick = (k: string) => (!fd || td || k < fd ? onChange(`${k}T${ft}`, '') : onChange(from, `${k}T${tt}`));
  const label = (d: string) => (d ? new Date(`${d}T00:00`).toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' }) : tr('Select a day'));
  const times = (v: string) => (TIMES.includes(v) ? TIMES : [...TIMES, v].sort());

  return (
    <div className="space-y-4">
      <div className="flex items-stretch gap-2">
        {([[t('common.from'), fd, ft, (v: string) => onChange(`${fd}T${v}`, to)], [t('common.to'), td, tt, (v: string) => onChange(from, `${td}T${v}`)]] as const).map(([l, d, time, set], i) => (
          <div key={l} className="contents">
            {i === 1 && <ArrowForward className="h-4 w-4 shrink-0 self-center text-zinc-400" />}
            <div className={`min-w-0 flex-1 rounded-lg border p-3 ${(i === 0 ? !fd || !!td : !!fd && !td) ? 'border-brand-500' : 'border-zinc-200 dark:border-zinc-800'}`}>
              <div className="text-xs text-zinc-500">{l}</div>
              <div className={`mt-0.5 truncate text-sm font-semibold ${d ? '' : 'text-zinc-400'}`}>{label(d)}</div>
              <select aria-label={`${l}: ${tr('Time')}`} className="input mt-2 h-9 tabular-nums" disabled={!d} value={time} onChange={(e) => set(e.target.value)}>{times(time).map((x) => <option key={x}>{x}</option>)}</select>
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
        <div className="mb-2 flex items-center justify-between">
          <button type="button" className="btn-ghost h-9 w-9 px-0" disabled={atStart} onClick={() => move(-1)} aria-label={tr('Previous month')}><ChevronBack className="h-4 w-4" /></button>
          <span className="inline-flex items-center gap-2 text-sm font-semibold" aria-live="polite"><CalendarDays className="h-4 w-4 text-zinc-400" />{month.toLocaleDateString(loc, { month: 'long', year: 'numeric' })}</span>
          <button type="button" className="btn-ghost h-9 w-9 px-0" onClick={() => move(1)} aria-label={tr('Next month')}><ChevronForward className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-7 text-center">
          {days.slice(0, 7).map((d) => <span key={d.getDay()} className="truncate py-1 text-[11px] text-zinc-500">{d.toLocaleDateString(loc, { weekday: i18n.language === 'ar' ? 'long' : 'short' }).replace(/^ال/, '')}</span>)}
          {days.map((d) => {
            const k = key(d);
            const edge = k === fd || k === td; const mid = !!fd && !!td && k > fd && k < td;
            const out = d.getMonth() !== month.getMonth();
            if (out) return <span key={k} />;
            return (
              <button key={k} type="button" disabled={k < today} onClick={() => pick(k)} aria-pressed={edge || mid} aria-label={d.toLocaleDateString(loc, { dateStyle: 'full' })}
                className={`h-10 text-sm tabular-nums transition-colors disabled:text-zinc-300 dark:disabled:text-zinc-700 ${edge ? 'rounded-lg bg-brand-600 font-semibold text-white' : mid ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-zinc-100' : `rounded-lg enabled:hover:bg-zinc-100 dark:enabled:hover:bg-zinc-800 ${k === today ? 'font-bold text-brand-600' : ''}`}`}>{d.getDate()}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
