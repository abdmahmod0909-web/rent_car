import { useEffect, useRef, useState } from 'react';
import FileInput from '../components/FileInput';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';
import { useAuth } from '../store/auth';
import { Empty, ErrorBox, Field, Modal, Spinner } from '../components/ui';
import { Ico, ArrowForward } from '../components/Icon';
import { CheckCheck } from 'lucide-react';

export default function Chat() {
  const { id } = useParams();
  const base = useAuth((s) => s.user?.role) === 'RENTAL_OWNER' ? '/owner/chat' : '/chat';
  const { t } = useTranslation();
  const list = useQuery({ queryKey: ['conversations'], queryFn: async () => (await api.get('/conversations')).data as any[] });
  return (
    <div className="grid gap-4 md:grid-cols-[280px_1fr]">
      <aside className={`space-y-2 ${id ? 'hidden md:block' : ''}`}>
        <h1 className="text-xl font-bold">{t('nav.messages')}</h1>
        {list.isLoading && <Spinner />}
        {list.data && !list.data.length && <Empty />}
        {list.data?.map((c) => (
          <Link key={c.id} to={`${base}/${c.id}`} className={`card block ${c.id === id ? 'ring-2 ring-brand-600' : ''}`}>
            <div className="flex justify-between"><b>{c.counterpart.name}</b>{c.unread > 0 && <span className="rounded-full bg-red-600 px-2 text-xs text-white">{c.unread}</span>}</div>
            <div className="text-xs text-slate-500">{c.car ? `${c.car.brand} ${c.car.model}` : ''}</div>
            <div className="truncate text-sm">{c.lastMessage?.type === 'OFFER' ? `🏷 ${t('chat.offer')}` : c.lastMessage?.body ?? (c.lastMessage ? '📷' : '')}</div>
          </Link>
        ))}
      </aside>
      <section className={id ? '' : 'hidden md:block'}>{id ? <Thread key={id} id={id} base={base} conv={list.data?.find((c) => c.id === id)} /> : <p className="p-8 text-center text-slate-500">…</p>}</section>
    </div>
  );
}

function Thread({ id, conv, base }: { id: string; conv?: any; base: string }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const me = useAuth((s) => s.user)!;
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [modal, setModal] = useState<'offer' | 'request' | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const bottom = useRef<HTMLDivElement>(null);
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
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.data?.length]);

  const send = useMutation({ mutationFn: () => api.post(`/conversations/${id}/messages`, { body: text }), onSuccess: () => { setText(''); void msgs.refetch(); }, onError: setErr });
  const image = useMutation({ mutationFn: async (f: File) => { const fd = new FormData(); fd.append('file', f); return api.post(`/conversations/${id}/images`, fd); }, onSuccess: () => void msgs.refetch(), onError: setErr });
  const respond = useMutation({ mutationFn: ({ offerId, accept }: { offerId: string; accept: boolean }) => api.post(`/offers/${offerId}/${accept ? 'accept' : 'decline'}`), onSuccess: () => void msgs.refetch(), onError: setErr });

  return (
    <div className="card flex h-[70vh] flex-col p-0">
      <div className="flex items-center justify-between border-b p-3 dark:border-slate-700">
        <button className="md:hidden" onClick={() => nav(base)}>‹</button>
        <b>{conv?.counterpart.name}</b>
        <div className="flex gap-2">
          {me.role === 'CUSTOMER' && conv?.car && <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setModal('request')}>{t('car.requestOffer')}</button>}
          {me.role === 'RENTAL_OWNER' && conv?.car && <button className="btn-primary px-2 py-1 text-xs" onClick={() => setModal('offer')}>{t('chat.makeOffer')}</button>}
        </div>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {msgs.isLoading && <Spinner />}
        {msgs.data?.map((m) => {
          const mine = m.senderId === me.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-700'}`}>
                {m.type === 'IMAGE' && <img src={m.imageUrl} className="max-h-60 rounded" alt="" />}
                {m.type === 'OFFER' && m.offer ? <OfferCard o={m.offer} me={me.role} conv={conv} respond={(accept) => respond.mutate({ offerId: m.offer.id, accept })} nav={nav} /> : m.body && <span>{m.body}</span>}
                <div className="mt-1 text-[10px] opacity-70">{new Date(m.createdAt).toLocaleTimeString()} {mine && m.readAt && <CheckCheck className="inline-block h-3 w-3 align-[-2px]" />}</div>
              </div>
            </div>
          );
        })}
        {typing && <div className="text-xs text-slate-500">…</div>}
        <div ref={bottom} />
      </div>
      {!!err && <ErrorBox error={err} />}
      <form className="flex gap-2 border-t p-2 dark:border-slate-700" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }}>
        <FileInput variant="icon" accept="image/*" resetAfter busy={image.isPending} onFiles={(f) => f[0] && image.mutate(f[0])} />
        <input className="input" value={text} placeholder={t('chat.type')} onChange={(e) => { setText(e.target.value); getSocket()?.emit('typing', { conversationId: id, typing: true }); }} onBlur={() => getSocket()?.emit('typing', { conversationId: id, typing: false })} />
        <button className="btn-primary" disabled={send.isPending}>{t('chat.send')}</button>
      </form>
      {conv?.car && <OfferModals kind={modal} close={() => setModal(null)} convId={id} carId={conv.car.id} onDone={() => { setModal(null); void msgs.refetch(); }} onErr={setErr} />}
    </div>
  );
}

function OfferCard({ o, me, conv, respond, nav }: { o: any; me: string; conv?: any; respond: (a: boolean) => void; nav: (p: string) => void }) {
  const { t } = useTranslation();
  const price = o.customPrice != null ? `${Number(o.customPrice).toFixed(3)} JOD` : `${o.discountType === 'PERCENTAGE' ? `${Number(o.discountValue)}%` : `${Number(o.discountValue).toFixed(3)} JOD`} ${t('common.discount')}`;
  return (
    <div className="space-y-1 text-start">
      <div className="flex items-center gap-1.5 font-bold"><Ico e="🏷" className="h-4 w-4" /> {t('chat.offer')}</div>
      <div>{price}</div>
      <div className="text-xs">{new Date(o.startAt).toLocaleDateString()} <ArrowForward className="inline-block h-3 w-3" /> {new Date(o.endAt).toLocaleDateString()}</div>
      {o.note && <div className="text-xs">{o.note}</div>}
      <div className="text-xs opacity-80">{o.status}{o.status === 'PENDING' && ` · ${new Date(o.expiresAt).toLocaleString()}`}</div>
      {me === 'CUSTOMER' && o.status === 'PENDING' && <div className="flex gap-2 pt-1"><button className="btn-primary px-2 py-1 text-xs" onClick={() => respond(true)}>{t('chat.accept')}</button><button className="btn-ghost px-2 py-1 text-xs" onClick={() => respond(false)}>{t('chat.decline')}</button></div>}
      {me === 'CUSTOMER' && o.status === 'ACCEPTED' && <button className="btn-primary px-2 py-1 text-xs" onClick={() => nav(`/cars/${o.carId}/book?offerId=${o.id}&from=${encodeURIComponent(toLocal(o.startAt))}&to=${encodeURIComponent(toLocal(o.endAt))}`)}>{t('chat.useOffer')}</button>}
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
        <Field label={t('common.from')}><input className="input" type="datetime-local" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label={t('common.to')}><input className="input" type="datetime-local" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        {kind === 'offer' && <>
          <Field label={t('chat.customPrice')}><input className="input" type="number" step="0.001" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2"><select className="input" value={f.dtype} onChange={(e) => setF({ ...f, dtype: e.target.value })}><option value="PERCENTAGE">%</option><option value="FIXED">JOD</option></select><input className="input" type="number" step="0.001" placeholder={t('chat.discountValue')} value={f.dval} onChange={(e) => setF({ ...f, dval: e.target.value })} /></div>
          <Field label={t('chat.expires')}><input className="input" type="number" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} /></Field>
        </>}
        <Field label={t('common.note')}><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <button className="btn-primary w-full" disabled={!f.from || !f.to || go.isPending} onClick={() => go.mutate()}>{t('common.confirm')}</button>
      </div>
    </Modal>
  );
}
