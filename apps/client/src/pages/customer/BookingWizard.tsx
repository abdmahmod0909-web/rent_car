import { useRef, useState } from 'react';
import FileInput from '../../components/FileInput';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, errMsg, fils } from '../../lib/api';
import { currentPosition } from '../../lib/platform';
import { ErrorBox, Field, SignaturePad, Spinner } from '../../components/ui';
import { ProfileForm } from './Profile';
import { Ico } from '../../components/Icon';
import { tr } from '../../lib/tr';

type Step = 'setup' | 'contract' | 'pay';

export default function BookingWizard() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const { t } = useTranslation();
  const nav = useNavigate();
  const existing = sp.get('booking');
  const [step, setStep] = useState<Step>(existing ? 'contract' : 'setup');
  const [bookingId, setBookingId] = useState<string | null>(existing);
  const [err, setErr] = useState<unknown>(null);

  const [from, setFrom] = useState(sp.get('from') ?? '');
  const [to, setTo] = useState(sp.get('to') ?? '');
  const [promo] = useState(sp.get('promo') ?? '');
  const offerId = sp.get('offerId') ?? '';
  const [handover, setHandover] = useState<'STORE_PICKUP' | 'DELIVERY'>('STORE_PICKUP');
  const [ret, setRet] = useState<'RETURN_TO_STORE' | 'PICKUP_FROM_CUSTOMER'>('RETURN_TO_STORE');
  const [dLoc, setDLoc] = useState({ lat: '', lng: '', address: '' });
  const [rLoc, setRLoc] = useState({ lat: '', lng: '', address: '' });
  const [areaId, setAreaId] = useState('');
  const [radius, setRadius] = useState('');
  const [consent, setConsent] = useState(false);

  const car = useQuery({ queryKey: ['car', id], queryFn: async () => (await api.get(`/cars/${id}`)).data });
  const areas = useQuery({ queryKey: ['areas'], queryFn: async () => (await api.get('/areas')).data as any[] });
  const me = useQuery({ queryKey: ['me'], queryFn: async () => (await api.get('/users/me')).data });
  const ready = !!from && !!to && new Date(to) > new Date(from);
  const loc = (l: typeof dLoc) => (l.lat && l.lng ? { lat: Number(l.lat), lng: Number(l.lng) } : undefined);
  const quote = useQuery({
    queryKey: ['quote', id, from, to, promo, handover, ret, dLoc.lat, dLoc.lng, rLoc.lat, rLoc.lng], enabled: ready,
    queryFn: async () => (await api.post('/pricing/quote', {
      carId: id, start: new Date(from).toISOString(), end: new Date(to).toISOString(), ...(promo && { promoCode: promo }), ...(offerId && { offerId }),
      handoverMethod: handover, returnMethod: ret, ...(loc(dLoc) && { deliveryLocation: loc(dLoc) }), ...(loc(rLoc) && { returnLocation: loc(rLoc) }),
    })).data,
  });

  const useHere = async (set: (l: typeof dLoc) => void) => { try { const p = await currentPosition(); set({ lat: p.lat.toFixed(6), lng: p.lng.toFixed(6), address: 'Current location' }); } catch (e) { setErr(e); } };

  const profileOk = !!me.data?.profile?.hasIdDocument && !!me.data?.profile?.hasLicenseDocument && !!me.data?.profile?.nationalIdMasked;
  const create = useMutation({
    mutationFn: async () => (await api.post('/bookings', {
      carId: id, start: new Date(from).toISOString(), end: new Date(to).toISOString(), ...(promo && { promoCode: promo }), ...(offerId && { offerId }),
      handoverMethod: handover, returnMethod: ret,
      ...(loc(dLoc) && { deliveryLocation: loc(dLoc), deliveryAddress: dLoc.address || undefined }),
      ...(loc(rLoc) && { returnLocation: loc(rLoc), returnAddress: rLoc.address || undefined }),
      allowedArea: areaId ? { areaId } : { center: { lat: car.data.store.lat, lng: car.data.store.lng }, radiusKm: Number(radius) },
      trackingConsent: true,
    })).data,
    onSuccess: (b) => { setBookingId(b.id); setStep('contract'); setErr(null); },
    onError: setErr,
  });

  if (car.isLoading || me.isLoading) return <Spinner />;
  const q = quote.data?.quote;
  const canCreate = ready && quote.data?.available && consent && profileOk && (areaId || Number(radius) >= 1) &&
    (handover !== 'DELIVERY' || loc(dLoc)) && (ret !== 'PICKUP_FROM_CUSTOMER' || loc(rLoc));
  const steps: [Step, string][] = [['setup', t('booking.step1')], ['contract', t('booking.step4')], ['pay', t('booking.step5')]];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">{car.data.brand} {car.data.model}</h1>
      <ol className="flex gap-2 text-xs">{steps.map(([s, l]) => <li key={s} className={`flex-1 rounded-full px-3 py-1 text-center ${s === step ? 'bg-brand-600 text-white' : 'bg-slate-200 dark:bg-slate-700'}`}>{l}</li>)}</ol>
      {!!err && <ErrorBox error={err} />}

      {step === 'setup' && (
        <div className="space-y-4">
          <section className="card grid grid-cols-2 gap-3">
            <Field label={t('common.from')}><input className="input" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field label={t('common.to')}><input className="input" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          </section>
          <section className="card space-y-3">
            <h3 className="font-semibold">{t('booking.step2')}</h3>
            <select className="input" value={handover} onChange={(e) => setHandover(e.target.value as any)}><option value="STORE_PICKUP">{t('booking.pickup')}</option>{car.data.deliveryAllowed && car.data.store.delivery?.enabled && <option value="DELIVERY">{t('booking.deliveryTo')}</option>}</select>
            {handover === 'DELIVERY' && <LocBox v={dLoc} set={setDLoc} here={() => useHere(setDLoc)} />}
            <select className="input" value={ret} onChange={(e) => setRet(e.target.value as any)}><option value="RETURN_TO_STORE">{t('booking.returnStore')}</option>{car.data.deliveryAllowed && car.data.store.delivery?.enabled && <option value="PICKUP_FROM_CUSTOMER">{t('booking.returnPickup')}</option>}</select>
            {ret === 'PICKUP_FROM_CUSTOMER' && <LocBox v={rLoc} set={setRLoc} here={() => useHere(setRLoc)} />}
          </section>
          <section className="card space-y-2">
            <h3 className="font-semibold">{t('booking.area')}</h3>
            <p className="text-xs text-slate-500">{t('booking.areaHint')}</p>
            <select className="input" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              <option value="">{t('booking.customRadius')}</option>
              {areas.data?.map((a) => <option key={a.id} value={a.id}>{a.nameEn} / {a.nameAr}</option>)}
            </select>
            {!areaId && <input className="input" type="number" min={1} max={500} placeholder="km" value={radius} onChange={(e) => setRadius(e.target.value)} />}
          </section>
          <section className="card space-y-2">
            <h3 className="font-semibold">{t('nav.profile')}</h3>
            {profileOk ? <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400"><Ico e="✓" className="h-4 w-4" /> {me.data.profile.nationalIdMasked} · {me.data.profile.licenseNumberMasked}</p> : <ProfileForm onSaved={() => void me.refetch()} />}
          </section>
          <section className="card space-y-2">
            <h3 className="font-semibold">{t('booking.consentTitle')}</h3>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t('booking.consent')}</label>
          </section>
          {q && (
            <section className="card space-y-1 text-sm">
              {q.lines.map((l: any, i: number) => <div key={i} className="flex justify-between"><span>{l.count} × {t(`common.${l.unit.toLowerCase()}`)}</span><span>{fils(l.amount)}</span></div>)}
              {q.discountsApplied.map((d: any) => <div key={d.discountId} className="flex justify-between text-brand-700"><span>{d.name}</span><span>-{fils(d.amount)}</span></div>)}
              {q.deliveryFee > 0 && <div className="flex justify-between"><span>{t('common.delivery')}</span><span>{fils(q.deliveryFee)}</span></div>}
              {q.taxAmount > 0 && <div className="flex justify-between"><span>{t('common.tax')} {q.taxPercent}%</span><span>{fils(q.taxAmount)}</span></div>}
              <div className="flex justify-between text-base font-bold"><span>{t('common.total')}</span><span>{fils(q.total)}</span></div>
              <div className="flex justify-between text-slate-500"><span>{t('common.deposit')}</span><span>{fils(q.deposit)}</span></div>
            </section>
          )}
          {!!quote.error && <p className="text-sm text-red-600">{errMsg(quote.error)}</p>}
          {quote.data && !quote.data.available && <p className="text-sm text-red-600">{t('car.unavailable')}</p>}
          <button className="btn-primary w-full" disabled={!canCreate || create.isPending} onClick={() => create.mutate()}>{t('common.next')}</button>
        </div>
      )}

      {step === 'contract' && bookingId && <ContractStep bookingId={bookingId} fullName={me.data.fullName} onSigned={() => setStep('pay')} onErr={setErr} />}
      {step === 'pay' && bookingId && <PayStep bookingId={bookingId} onDone={() => nav(`/bookings/${bookingId}`, { replace: true })} onErr={setErr} />}
    </div>
  );
}

function LocBox({ v, set, here }: { v: { lat: string; lng: string; address: string }; set: (l: any) => void; here: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <input className="input col-span-2" placeholder={tr("Address")} value={v.address} onChange={(e) => set({ ...v, address: e.target.value })} />
      <input className="input" placeholder={tr("Latitude")} value={v.lat} onChange={(e) => set({ ...v, lat: e.target.value })} />
      <input className="input" placeholder={tr("Longitude")} value={v.lng} onChange={(e) => set({ ...v, lng: e.target.value })} />
      <button type="button" className="btn-ghost col-span-2" onClick={here}><Ico e="📍" className="h-4 w-4" /> GPS</button>
    </div>
  );
}

function ContractStep({ bookingId, fullName, onSigned, onErr }: { bookingId: string; fullName: string; onSigned: () => void; onErr: (e: unknown) => void }) {
  const { t } = useTranslation();
  const c = useQuery({ queryKey: ['contract', bookingId], queryFn: async () => (await api.get(`/bookings/${bookingId}/contract`)).data });
  const [atEnd, setAtEnd] = useState(false);
  const [name, setName] = useState('');
  const [sig, setSig] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const sign = useMutation({
    mutationFn: () => api.post(`/bookings/${bookingId}/contract/sign`, {
      typedName: name, signatureImage: sig, readToEnd: true, agreed: true, contentHash: c.data.contentHash,
      deviceInfo: { ua: navigator.userAgent, lang: navigator.language, screen: `${screen.width}x${screen.height}`, tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
    }),
    onSuccess: onSigned, onError: onErr,
  });
  if (c.isLoading) return <Spinner />;
  if (c.error) return <ErrorBox error={c.error} />;
  if (c.data.customerSigned) return <button className="btn-primary w-full" onClick={onSigned}>{t('common.next')}</button>;
  return (
    <div className="space-y-3">
      {c.data.attachmentUrl && <a className="btn-ghost" href={c.data.attachmentUrl} target="_blank" rel="noreferrer">PDF</a>}
      <div ref={box} className="card h-96 overflow-y-auto text-sm leading-relaxed" dir={c.data.language === 'ar' ? 'rtl' : 'ltr'}
        onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setAtEnd(true); }}
        dangerouslySetInnerHTML={{ __html: c.data.html }} />
      {!atEnd && <p className="text-xs text-amber-600">{t('booking.readContract')}</p>}
      <fieldset disabled={!atEnd} className="space-y-3 disabled:opacity-50">
        <Field label={`${t('booking.typedName')} (${fullName})`}><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div><span className="label">{t('booking.draw')}</span><SignaturePad onChange={setSig} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{t('booking.agree')}</label>
        <button className="btn-primary w-full" disabled={!name || !sig || !agree || sign.isPending} onClick={() => sign.mutate()}>{t('booking.sign')}</button>
      </fieldset>
    </div>
  );
}

function PayStep({ bookingId, onDone, onErr }: { bookingId: string; onDone: () => void; onErr: (e: unknown) => void }) {
  const { t } = useTranslation();
  const methods = useQuery({ queryKey: ['methods', bookingId], queryFn: async () => (await api.get(`/payments/methods/${bookingId}`)).data as any[] });
  const [pay, setPay] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const keyRef = useRef(crypto.randomUUID());
  const label: Record<string, string> = { CARD: t('booking.card'), APPLE_PAY: t('booking.applePay'), GOOGLE_PAY: t('booking.googlePay'), CLIQ: t('booking.cliq'), CASH_ON_PICKUP: t('booking.cash') };
  const checkout = useMutation({
    mutationFn: async (method: string) => (await api.post('/payments/checkout', { bookingId, method }, { headers: { 'Idempotency-Key': keyRef.current + method } })).data,
    onSuccess: async (p) => {
      setPay(p);
      if (p.checkout?.redirectUrl) { window.location.href = p.checkout.redirectUrl; return; }
      if (p.method === 'CARD' || p.method === 'APPLE_PAY' || p.method === 'GOOGLE_PAY') { try { await api.post(`/payments/${p.id}/confirm`); onDone(); } catch (e) { onErr(e); } }
      else if (p.method === 'CASH_ON_PICKUP') onDone();
    },
    onError: onErr,
  });
  const proof = useMutation({
    mutationFn: async () => { const fd = new FormData(); fd.append('file', file!); return api.post(`/payments/${pay.id}/cliq-proof`, fd); },
    onSuccess: onDone, onError: onErr,
  });
  if (methods.isLoading) return <Spinner />;
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{t('booking.holdNotice')}</p>
      {!pay?.cliq && methods.data?.map((m) => <button key={m.method} className="btn-ghost w-full justify-start" disabled={checkout.isPending} onClick={() => checkout.mutate(m.method)}>{label[m.method] ?? m.method}</button>)}
      {pay?.cliq && (
        <div className="card space-y-3">
          <p className="text-sm">{t('booking.cliqHelp')}</p>
          <div className="rounded bg-slate-100 p-3 text-center font-mono dark:bg-slate-700">{pay.cliq.alias}<br />{pay.cliq.amount.toFixed(3)} {pay.cliq.currency} · {pay.cliq.reference}</div>
          <FileInput accept="image/*,application/pdf" icon="🧾" onFiles={(f) => setFile(f[0] ?? null)} />
          <button className="btn-primary w-full" disabled={!file || proof.isPending} onClick={() => proof.mutate()}>{t('booking.uploadProof')}</button>
        </div>
      )}
    </div>
  );
}
