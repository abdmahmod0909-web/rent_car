import { useEffect, useRef, useState } from 'react';
import FileInput from '../components/FileInput';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';
import { useAuth } from '../store/auth';
import { Empty, ErrorBox, Field, Modal, Skeleton, Spinner, StatusBadge } from '../components/ui';
import { Avatar } from '../components/dash';
import DateRange from '../components/DateRange';
import { locale } from '../lib/date';
import { tr } from '../lib/tr';
import { ArrowForward, ChevronBack } from '../components/Icon';
import { Check, CheckCheck, ImageIcon, MessageSquare, SendHorizontal, Tag } from 'lucide-react';

export default function Chat() {
  const { id } = useParams();
  const base = useAuth((s) => s.user?.role) === 'RENTAL_OWNER' ? '/owner/chat' : '/chat';
  const { t } = useTranslation();
  const loc = locale();
  const list = useQuery({ queryKey: ['conversations'], queryFn: async () => (await api.get('/conversations')).data as any[] });
  return (
    <div className="card grid h-[calc(100dvh-13rem)] min-h-[26rem] overflow-hidden p-0 md:h-[calc(100dvh-10rem)] lg:grid-cols-[19rem_1fr]">
      <aside className={`flex min-h-0 flex-col border-zinc-200 dark:border-zinc-800 lg:border-e ${id ? 'hidden lg:flex' : ''}`}>
        <h1 className="border-b border-zinc-200 px-4 py-4 text-lg font-bold dark:border-zinc-800">{t('nav.messages')}</h1>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {list.isLoading && <div className="space-y-2 p-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>}
          {!!list.error && <ErrorBox error={list.error} />}
          {list.data && !list.data.length && <Empty title={tr('No conversations yet')} hint={tr('Open a car and message its store to start one.')} />}
          {list.data?.map((c) => {
            const last = c.lastMessage;
            return (
              <Link key={c.id} to={`${base}/${c.id}`} aria-current={c.id === id ? 'page' : undefined} className={`flex items-center gap-3 rounded-lg p-3 transition-colors ${c.id === id ? 'bg-brand-50 dark:bg-brand-500/10' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/60'}`}>
                <Avatar name={c.counterpart.name} className="!h-10 !w-10" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><b className="truncate text-sm">{c.counterpart.name}</b>{c.lastMessageAt && <bdi className="shrink-0 text-[11px] text-zinc-600 dark:text-zinc-400">{when(c.lastMessageAt, loc)}</bdi>}</span>
                  <span className="flex items-center justify-between gap-2">
                    <span className={`flex min-w-0 items-center gap-1 text-xs ${c.unread ? 'font-semibold' : 'text-zinc-600 dark:text-zinc-400'}`}>
                      {last?.type === 'OFFER' ? <><Tag className="h-3 w-3 shrink-0" />{t('chat.offer')}</> : last?.body ? <bdi className="truncate">{last.body}</bdi> : last ? <><ImageIcon className="h-3 w-3 shrink-0" />{tr('Photo')}</> : c.car ? <bdi className="truncate">{c.car.brand} {c.car.model}</bdi> : null}
                    </span>
                    {c.unread > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 text-[11px] font-semibold text-white">{c.unread}</span>}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </aside>
      <section className={`min-h-0 min-w-0 ${id ? '' : 'hidden lg:block'}`}>{id ? <Thread key={id} id={id} base={base} conv={list.data?.find((c) => c.id === id)} /> : (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center"><span className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-100 text-zinc-400 dark:bg-zinc-800"><MessageSquare className="h-6 w-6" /></span><p className="font-medium">{tr('Select a conversation')}</p><p className="text-sm text-zinc-500">{tr('Your messages will appear here.')}</p></div>
      )}</section>
    </div>
  );
}

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
const time = (iso: string, loc: string) => new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
const day = (iso: string, loc: string) => (sameDay(iso, new Date().toISOString()) ? tr('Today') : new Date(iso).toLocaleDateString(loc, { day: 'numeric', month: 'short' }));
const when = (iso: string, loc: string) => (sameDay(iso, new Date().toISOString()) ? time(iso, loc) : day(iso, loc));

function Thread({ id, conv, base }: { id: string; conv?: any; base: string }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user)!;
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [modal, setModal] = useState<'offer' | 'request' | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const loc = locale();
  const box = useRef<HTMLDivElement>(null);
  const msgs = useQuery({ queryKey: ['messages', id], queryFn: async () => (await api.get(`/conversations/${id}/messages`)).data as any[] });

  useEffect(() => {
    void api.post(`/conversations/${id}/read`).then(() => qc.invalidateQueries({ queryKey: ['conversations'] }));
    const s = getSocket();
    const onNew = (m: any) => { if (m.conversationId !== id) return; qc.setQueryData(['messages', id], (old: any[] = []) => (old.some((x) => x.id === m.id) ? old : [...old, m])); void api.post(`/conversations/${id}/read`); };
    const onOffer = () => void qc.invalidateQueries({ queryKey: ['messages', id] });
    const onTyping = (p: any) => { if (p.conversationId === id) { setTyping(p.typing); } };
    s?.on('message:new', onNew); s?.on('offer:updated', onOffer); s?.on('typing', onTyping);
    return () => { s?.off('message:new', onNew); s?.off('offer:updated', onOffer); s?.off('typing', onTyping); };
  }, [id, qc]);
  // Scroll the thread itself, never the page.
  const toEnd = () => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; };
  useEffect(toEnd, [msgs.data?.length, typing]);

  const send = useMutation({ mutationFn: () => api.post(`/conversations/${id}/messages`, { body: text }), onSuccess: () => { setText(''); void msgs.refetch(); }, onError: setErr });
  const image = useMutation({ mutationFn: async (f: File) => { const fd = new FormData(); fd.append('file', f); return api.post(`/conversations/${id}/images`, fd); }, onSuccess: () => void msgs.refetch(), onError: setErr });
  const respond = useMutation({ mutationFn: ({ offerId, accept }: { offerId: string; accept: boolean }) => api.post(`/offers/${offerId}/${accept ? 'accept' : 'decline'}`), onSuccess: () => void msgs.refetch(), onError: setErr });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-zinc-200 px-3 py-3 dark:border-zinc-800 sm:px-4">
        <button className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 lg:hidden" onClick={() => nav(base)} aria-label={tr('Back')}><ChevronBack className="h-5 w-5" /></button>
        {conv ? <Avatar name={conv.counterpart.name} /> : <Skeleton className="h-9 w-9 !rounded-full" />}
        <div className="min-w-0 flex-1"><b className="block truncate text-sm">{conv?.counterpart.name}</b><span className="block truncate text-xs text-zinc-500">{typing ? tr('Typing…') : conv?.car && <bdi>{conv.car.brand} {conv.car.model}</bdi>}</span></div>
        {me.role === 'CUSTOMER' && conv?.car && <button className="btn-ghost h-9 shrink-0 px-2.5 text-xs sm:px-3" aria-label={t('car.requestOffer')} onClick={() => setModal('request')}><Tag className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('car.requestOffer')}</span></button>}
        {me.role === 'RENTAL_OWNER' && conv?.car && <button className="btn-primary h-9 shrink-0 px-2.5 text-xs sm:px-3" aria-label={t('chat.makeOffer')} onClick={() => setModal('offer')}><Tag className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('chat.makeOffer')}</span></button>}
      </header>
      <div ref={box} role="log" tabIndex={0} aria-label={t('nav.messages')} aria-live="polite" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-zinc-50 p-4 dark:bg-zinc-950/50">
        {msgs.isLoading && <Spinner />}
        {!!msgs.error && <ErrorBox error={msgs.error} />}
        {msgs.data && !msgs.data.length && <Empty title={tr('No messages yet')} hint={tr('Say hello and ask about the car.')} />}
        {msgs.data?.map((m, i) => {
          const mine = m.senderId === me.id;
          const prev = msgs.data[i - 1]; const next = msgs.data[i + 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          const first = newDay || prev.senderId !== m.senderId;
          const last = !next || next.senderId !== m.senderId || !sameDay(next.createdAt, m.createdAt);
          const offer = m.type === 'OFFER' && m.offer;
          return (
            <div key={m.id}>
              {newDay && <div className="my-4 text-center text-[11px] font-medium text-zinc-500">{day(m.createdAt, loc)}</div>}
              <div className={`flex ${mine ? 'justify-end' : 'justify-start'} ${first ? 'mt-3' : 'mt-1'}`}>
                <div className={`max-w-[82%] rounded-2xl text-sm sm:max-w-[70%] ${m.type === 'IMAGE' ? 'p-1' : 'px-3.5 py-2'} ${offer ? 'border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900' : mine ? 'bg-brand-600 text-white' : 'border border-zinc-200 bg-white dark:border-transparent dark:bg-zinc-800'} ${last ? (mine ? 'rounded-ee-md' : 'rounded-es-md') : ''}`}>
                  {m.type === 'IMAGE' && <img src={m.imageUrl} className="max-h-72 rounded-xl" alt={tr('Photo')} onLoad={toEnd} />}
                  {offer ? <OfferCard o={m.offer} me={me.role} busy={respond.isPending} respond={(accept) => respond.mutate({ offerId: m.offer.id, accept })} nav={nav} /> : m.body && <p dir="auto" className="whitespace-pre-wrap break-words">{m.body}</p>}
                </div>
              </div>
              {last && <div className={`mt-1 flex items-center gap-1 text-[11px] text-zinc-500 ${mine ? 'justify-end' : 'justify-start'}`}><bdi>{time(m.createdAt, loc)}</bdi>{mine && (m.readAt ? <CheckCheck aria-label={tr('Read')} className="h-3.5 w-3.5 text-brand-600" /> : <Check aria-label={tr('Sent')} className="h-3.5 w-3.5" />)}</div>}
            </div>
          );
        })}
        {typing && <div className="mt-3 inline-flex gap-1 rounded-2xl bg-white px-4 py-3 dark:bg-zinc-800" aria-label={tr('Typing…')}>{[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 motion-reduce:animate-none" style={{ animationDelay: `${i * 120}ms` }} />)}</div>}
      </div>
      {!!err && <div className="p-2"><ErrorBox error={err} /></div>}
      <form className="flex items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800" onSubmit={(e) => { e.preventDefault(); setErr(null); if (text.trim() && !send.isPending) send.mutate(); }}>
        <FileInput variant="icon" accept="image/*" resetAfter busy={image.isPending} label={tr('Attach a photo')} onFiles={(f) => f[0] && image.mutate(f[0])} />
        <input className="input" dir="auto" value={text} placeholder={t('chat.type')} aria-label={t('chat.type')} onChange={(e) => { setText(e.target.value); getSocket()?.emit('typing', { conversationId: id, typing: true }); }} onBlur={() => getSocket()?.emit('typing', { conversationId: id, typing: false })} />
        <button className="btn-primary w-10 shrink-0 px-0" disabled={send.isPending || !text.trim()} aria-label={t('chat.send')}><SendHorizontal className="h-4 w-4 rtl:-scale-x-100" /></button>
      </form>
      {conv?.car && <OfferModals kind={modal} close={() => setModal(null)} convId={id} carId={conv.car.id} onDone={() => { setModal(null); void msgs.refetch(); }} onErr={setErr} />}
    </div>
  );
}

function OfferCard({ o, me, busy, respond, nav }: { o: any; me: string; busy: boolean; respond: (a: boolean) => void; nav: (p: string) => void }) {
  const { t } = useTranslation();
  const loc = locale();
  const jod = (v: unknown) => `${Number(v).toFixed(3)} ${tr('JOD')}`;
  return (
    <div className="min-w-[13rem] space-y-2 py-1 text-start">
      <div className="flex items-center justify-between gap-3"><span className="flex items-center gap-1.5 text-xs font-semibold text-brand-700 dark:text-brand-500"><Tag className="h-3.5 w-3.5" />{t('chat.offer')}</span><StatusBadge status={o.status} /></div>
      <div className="text-lg font-bold"><bdi>{o.customPrice != null ? jod(o.customPrice) : o.discountType === 'PERCENTAGE' ? `${Number(o.discountValue)}%` : jod(o.discountValue)}</bdi>{o.customPrice == null && <span className="text-sm font-medium"> {t('common.discount')}</span>}</div>
      <div className="flex items-center gap-1.5 text-xs text-zinc-500"><bdi>{new Date(o.startAt).toLocaleDateString(loc)}</bdi><ArrowForward className="h-3 w-3" /><bdi>{new Date(o.endAt).toLocaleDateString(loc)}</bdi></div>
      {o.note && <p dir="auto" className="text-xs">{o.note}</p>}
      {o.status === 'PENDING' && <div className="text-xs text-zinc-500">{tr('Valid until')} <bdi>{new Date(o.expiresAt).toLocaleString(loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</bdi></div>}
      {me === 'CUSTOMER' && o.status === 'PENDING' && <div className="grid grid-cols-2 gap-2 pt-1"><button className="btn-primary h-9 text-xs" disabled={busy} onClick={() => respond(true)}>{t('chat.accept')}</button><button className="btn-ghost h-9 text-xs" disabled={busy} onClick={() => respond(false)}>{t('chat.decline')}</button></div>}
      {me === 'CUSTOMER' && o.status === 'ACCEPTED' && <button className="btn-primary h-9 w-full text-xs" onClick={() => nav(`/cars/${o.carId}/book?offerId=${o.id}&from=${encodeURIComponent(toLocal(o.startAt))}&to=${encodeURIComponent(toLocal(o.endAt))}`)}>{t('chat.useOffer')}</button>}
    </div>
  );
}
const toLocal = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

function OfferModals({ kind, close, convId, carId, onDone, onErr }: { kind: 'offer' | 'request' | null; close: () => void; convId: string; carId: string; onDone: () => void; onErr: (e: unknown) => void }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ from: '', to: '', price: '', dtype: 'PERCENTAGE', dval: '', hours: '48', note: '' });
  const go = useMutation({
    mutationFn: async (): Promise<unknown> => {
      const base = { carId, startAt: new Date(f.from).toISOString(), endAt: new Date(f.to).toISOString(), ...(f.note && { note: f.note }) };
      return kind === 'request' ? api.post(`/conversations/${convId}/offer-requests`, base)
        : api.post(`/conversations/${convId}/offers`, { ...base, expiresInHours: Number(f.hours), ...(f.price && { customPrice: Number(f.price) }), ...(f.dval && { discountType: f.dtype, discountValue: Number(f.dval) }) });
    },
    onSuccess: onDone, onError: onErr,
  });
  return (
    <Modal open={!!kind} onClose={close} title={kind === 'request' ? t('car.requestOffer') : t('chat.makeOffer')}>
      <div className="space-y-3">
        <DateRange from={f.from} to={f.to} onChange={(from, to) => setF({ ...f, from, to })} />
        {kind === 'offer' && <>
          <Field label={t('chat.customPrice')}><input className="input" type="number" step="0.001" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2"><select className="input" value={f.dtype} onChange={(e) => setF({ ...f, dtype: e.target.value })}><option value="PERCENTAGE">%</option><option value="FIXED">{tr('JOD')}</option></select><input className="input" type="number" step="0.001" placeholder={t('chat.discountValue')} value={f.dval} onChange={(e) => setF({ ...f, dval: e.target.value })} /></div>
          <Field label={t('chat.expires')}><input className="input" type="number" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
        </>}
        <Field label={t('common.note')}><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <button className="btn-primary w-full" disabled={!f.from || !f.to || go.isPending} onClick={() => go.mutate()}>{t('common.confirm')}</button>
      </div>
    </Modal>
  );
}
