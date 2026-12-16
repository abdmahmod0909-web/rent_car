import { ReactNode, useEffect, useRef, useState } from 'react';
import FileInput from '../../components/FileInput';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, fils } from '../../lib/api';
import { currentPosition } from '../../lib/platform';
import { ErrorBox, Field, FormSection, Notice, SignaturePad, Skeleton, Spinner, Stepper } from '../../components/ui';
import PhoneVerify from '../../components/PhoneVerify';
import DateRange from '../../components/DateRange';
import { ProfileForm } from './Profile';
import { ChevronBack, ChevronForward } from '../../components/Icon';
import { Banknote, CalendarDays, Car, CheckCircle2, CreditCard, FileText, IdCard, Info, KeyRound, Landmark, LocateFixed, MapPinned, ShieldCheck, Smartphone, Store, Truck } from 'lucide-react';
import { fmtDateTime } from '../../lib/date';
import { tr } from '../../lib/tr';

type Step = 'setup' | 'contract' | 'pay' | 'done';

export default function BookingWizard() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const { t, i18n } = useTranslation();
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

  const useHere = async (set: (l: typeof dLoc) => void) => { try { const p = await currentPosition(); set({ lat: p.lat.toFixed(6), lng: p.lng.toFixed(6), address: tr('Current location') }); } catch (e) { setErr(e); } };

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

  if (car.isLoading || me.isLoading) return <div className="mx-auto max-w-5xl space-y-4"><Skeleton className="h-8 w-60" /><Skeleton className="h-10 w-full" /><Skeleton className="h-96 w-full" /></div>;
  if (car.error || me.error) return <ErrorBox error={car.error ?? me.error} />;
  const c = car.data;
  const q = quote.data?.quote;
  // Some cars may only be driven in areas the store picked; the API rejects anything else.
  const restricted = c.allowedAreaIds?.length > 0;
  const areaOptions = (areas.data ?? []).filter((a) => !restricted || c.allowedAreaIds.includes(a.id));
  const delivers = c.deliveryAllowed && c.store.delivery?.enabled;
  // What still blocks the booking, in page order. The button stays disabled until this is empty.
  const missing = [
    !ready && tr('Choose pickup and return dates'),
    ready && quote.data?.available === false && t('car.unavailable'),
    handover === 'DELIVERY' && !loc(dLoc) && tr('Set the delivery location'),
    ret === 'PICKUP_FROM_CUSTOMER' && !loc(rLoc) && tr('Set the return location'),
    !areaId && (restricted || !(Number(radius) >= 1)) && tr('Choose a driving area or radius'),
    !me.data.phoneVerified && tr('Verify your phone number'),
    !profileOk && tr('Save your ID and driving licence'),
    !consent && tr('Agree to location tracking'),
  ].filter(Boolean) as string[];
  const canCreate = !missing.length && !!quote.data?.available;
  const steps: [Step, string][] = [['setup', tr('Trip details')], ['contract', t('booking.step4')], ['pay', t('booking.step5')], ['done', tr('Confirmation')]];
  const idx = steps.findIndex(([x]) => x === step);

  if (step === 'done') {
    return (
      <div className="mx-auto max-w-lg space-y-6 py-6">
        <Stepper steps={steps.map(([, l]) => l)} current={steps.length} />
        <div className="card space-y-4 p-8 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
          <div><h1 className="text-2xl font-bold">{tr('Booking submitted')}</h1><p className="mt-1 text-sm text-zinc-500">{tr('You can follow its status and every next step from the booking page.')}</p></div>
          <p className="font-medium"><bdi>{c.brand} {c.model}</bdi></p>
          <div className="flex flex-col gap-2">
            <button className="btn-primary h-11" onClick={() => nav(`/bookings/${bookingId}`, { replace: true })}>{tr('View booking')}</button>
            <Link className="btn-ghost h-11" to="/browse">{tr('Back to browsing')}</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link to={`/cars/${id}`} className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"><ChevronBack className="h-4 w-4" />{tr('Back to car')}</Link>
        <h1 className="mt-1 text-2xl font-bold">{tr('Complete your booking')}</h1>
      </div>
      <Stepper steps={steps.map(([, l]) => l)} current={idx} />
      <p className="text-sm font-semibold sm:hidden">{steps[idx]![1]}</p>
      {!!err && <ErrorBox error={err} />}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-5">
          {step === 'setup' && <>
            <FormSection icon={<CalendarDays className="h-4 w-4" />} title={t('booking.step1')} hint={tr('Tap a day for pickup, then a day for return.')}>
              <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
              {!!from && !!to && !ready && <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">{tr('Return must be after pickup')}</p>}
              {quote.data && !quote.data.available && <div className="mt-3"><Notice tone="error">{t('car.unavailable')}</Notice></div>}
            </FormSection>

            <FormSection icon={<KeyRound className="h-4 w-4" />} title={t('booking.step2')} hint={<bdi>{c.store.name} · {c.store.address}</bdi>}>
              <div className="space-y-5">
                <div><span className="label">{tr('Pickup')}</span>
                  <Choices value={handover} onChange={setHandover} options={[['STORE_PICKUP', t('booking.pickup'), <Store key="s" />], ...(delivers ? [['DELIVERY', t('booking.deliveryTo'), <Truck key="t" />] as Choice<'STORE_PICKUP' | 'DELIVERY'>] : [])]} />
                  {handover === 'DELIVERY' && <LocBox v={dLoc} set={setDLoc} here={() => useHere(setDLoc)} />}</div>
                <div><span className="label">{tr('Return')}</span>
                  <Choices value={ret} onChange={setRet} options={[['RETURN_TO_STORE', t('booking.returnStore'), <Store key="s" />], ...(delivers ? [['PICKUP_FROM_CUSTOMER', t('booking.returnPickup'), <Truck key="t" />] as Choice<'RETURN_TO_STORE' | 'PICKUP_FROM_CUSTOMER'>] : [])]} />
                  {ret === 'PICKUP_FROM_CUSTOMER' && <LocBox v={rLoc} set={setRLoc} here={() => useHere(setRLoc)} />}</div>
              </div>
            </FormSection>

            <FormSection icon={<MapPinned className="h-4 w-4" />} title={t('booking.area')} hint={t('booking.areaHint')}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={tr('Area')}><select className="input" value={areaId} onChange={(e) => setAreaId(e.target.value)}>
                  <option value="">{restricted ? tr('Choose an area') : t('booking.customRadius')}</option>
                  {areaOptions.map((a) => <option key={a.id} value={a.id}>{i18n.language === 'ar' ? a.nameAr : a.nameEn}</option>)}
                </select></Field>
                {!areaId && !restricted && <Field label={t('booking.customRadius')}><input className="input" type="number" inputMode="numeric" min={1} max={500} placeholder="50" value={radius} onChange={(e) => setRadius(e.target.value)} /></Field>}
              </div>
            </FormSection>

            {!me.data.phoneVerified && <FormSection icon={<Smartphone className="h-4 w-4" />} title={tr('Verify your phone number')} hint={tr('The store uses it to reach you about the booking.')}><PhoneVerify user={me.data} onVerified={() => void me.refetch()} /></FormSection>}

            <FormSection icon={<IdCard className="h-4 w-4" />} title={tr('Identity and driving licence')} hint={tr('Required once, before your first booking.')}>
              {profileOk ? <Notice><bdi>{me.data.profile.nationalIdMasked} · {me.data.profile.licenseNumberMasked}</bdi></Notice> : <ProfileForm onSaved={() => void me.refetch()} />}
            </FormSection>

            <label className={`card flex cursor-pointer items-start gap-3 p-5 text-sm transition-colors ${consent ? 'border-brand-500 dark:border-brand-500' : ''}`}>
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--b-600))]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span><b className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-brand-600" />{t('booking.consentTitle')}</b><span className="mt-1 block text-zinc-600 dark:text-zinc-400">{t('booking.consent')}</span></span>
            </label>
          </>}
          {step === 'contract' && bookingId && <ContractStep bookingId={bookingId} fullName={me.data.fullName} onSigned={() => { setErr(null); setStep('pay'); }} onErr={setErr} />}
          {step === 'pay' && bookingId && <PayStep bookingId={bookingId} onDone={() => { setErr(null); setStep('done'); }} onErr={setErr} />}
        </div>

        <aside className="card space-y-4 p-5 lg:sticky lg:top-24">
          <div className="flex items-center gap-3">
            {c.images?.[0]?.url ? <img src={c.images[0].url} alt="" className="h-16 w-24 shrink-0 rounded-lg object-cover" /> : <span className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-400 dark:bg-zinc-800"><Car className="h-6 w-6" /></span>}
            <div className="min-w-0"><div className="truncate font-semibold"><bdi>{c.brand} {c.model}</bdi></div><div className="truncate text-xs text-zinc-500"><bdi>{c.year}</bdi> · <bdi>{c.store.name}</bdi></div></div>
          </div>
          {ready && <dl className="space-y-1.5 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
            {[[t('common.from'), from], [t('common.to'), to]].map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="text-zinc-500">{l}</dt><dd><bdi>{fmtDateTime(v!)}</bdi></dd></div>)}
          </dl>}
          {ready && quote.isLoading && <div className="space-y-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /><Skeleton className="h-6 w-full" /></div>}
          {q && <div className="space-y-1.5 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
            {q.lines.map((l: any, i: number) => <Row key={i} l={<><bdi>{l.count}</bdi> × {t(`common.${l.unit.toLowerCase()}`)}</>} v={fils(l.amount)} />)}
            {q.discountsApplied.map((d: any) => <Row key={d.discountId} l={d.name} v={`-${fils(d.amount)}`} className="text-emerald-700 dark:text-emerald-400" />)}
            {q.deliveryFee > 0 && <Row l={t('common.delivery')} v={fils(q.deliveryFee)} />}
            {q.taxAmount > 0 && <Row l={<>{t('common.tax')} <bdi>{q.taxPercent}%</bdi></>} v={fils(q.taxAmount)} />}
            <Row l={t('common.total')} v={fils(q.total)} className="border-t border-zinc-100 pt-2 text-base font-bold dark:border-zinc-800" />
            <Row l={t('common.deposit')} v={fils(q.deposit)} className="text-zinc-500" />
          </div>}
          {!ready && step === 'setup' && <p className="border-t border-zinc-100 pt-3 text-sm text-zinc-500 dark:border-zinc-800">{tr('Choose your dates to see the price.')}</p>}
          {!!quote.error && <ErrorBox error={quote.error} />}
          {step === 'setup' && <>
            <button className="btn-primary h-11 w-full" disabled={!canCreate || create.isPending} onClick={() => create.mutate()}>{create.isPending ? tr('Creating booking…') : tr('Continue to contract')}<ChevronForward className="h-4 w-4" /></button>
            {missing.length > 0 && <ul className="space-y-1 text-xs text-zinc-500">{missing.map((m) => <li key={m} className="flex items-start gap-1.5"><Info className="mt-0.5 h-3 w-3 shrink-0" />{m}</li>)}</ul>}
          </>}
        </aside>
      </div>
    </div>
  );
}

const Row = ({ l, v, className = '' }: { l: ReactNode; v: string; className?: string }) => <div className={`flex justify-between gap-3 ${className}`}><span>{l}</span><bdi className="tabular-nums">{v}</bdi></div>;

type Choice<V extends string> = [V, string, ReactNode];
/** Radio group drawn as selectable cards. */
function Choices<V extends string>({ value, onChange, options }: { value: V; onChange: (v: V) => void; options: Choice<V>[] }) {
  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
      {options.map(([v, l, icon]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`flex items-center gap-3 rounded-lg border p-3 text-start text-sm font-medium transition-colors [&_svg]:h-4 [&_svg]:w-4 ${value === v ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-zinc-100' : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700'}`}>{icon}{l}</button>
      ))}
    </div>
  );
}

function LocBox({ v, set, here }: { v: { lat: string; lng: string; address: string }; set: (l: any) => void; here: () => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <input className="input col-span-2" aria-label={tr('Address')} placeholder={tr('Address')} value={v.address} onChange={(e) => set({ ...v, address: e.target.value })} />
      <input className="input" inputMode="decimal" aria-label={tr('Latitude')} placeholder={tr('Latitude')} value={v.lat} onChange={(e) => set({ ...v, lat: e.target.value })} />
      <input className="input" inputMode="decimal" aria-label={tr('Longitude')} placeholder={tr('Longitude')} value={v.lng} onChange={(e) => set({ ...v, lng: e.target.value })} />
      <button type="button" className="btn-ghost col-span-2" onClick={here}><LocateFixed className="h-4 w-4" /> {tr('Use my current location')}</button>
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
  // A contract that fits without scrolling never fires onScroll, so it counts as read.
  useEffect(() => { const el = box.current; if (el && el.scrollHeight <= el.clientHeight + 8) setAtEnd(true); }, [c.data?.html]);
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
      {c.data.attachmentUrl && <a className="btn-ghost" href={c.data.attachmentUrl} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" />{t('booking.contractPdf')}</a>}
      <div ref={box} tabIndex={0} aria-label={t('booking.step4')} className="card h-[28rem] overflow-y-auto p-6 text-sm leading-relaxed" dir={c.data.language === 'ar' ? 'rtl' : 'ltr'}
        onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setAtEnd(true); }}
        dangerouslySetInnerHTML={{ __html: c.data.html }} />
      {!atEnd && <Notice tone="warn">{t('booking.readContract')}</Notice>}
      <fieldset disabled={!atEnd} className="card space-y-4 p-5 transition-opacity disabled:opacity-50">
        <Field label={`${t('booking.typedName')} (${fullName})`}><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div><span className="label">{t('booking.draw')}</span><SignaturePad onChange={setSig} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{t('booking.agree')}</label>
        <button className="btn-primary h-11 w-full" disabled={!name || !sig || !agree || sign.isPending} onClick={() => sign.mutate()}>{sign.isPending ? tr('Saving…') : t('booking.sign')}</button>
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
    <FormSection icon={<CreditCard className="h-4 w-4" />} title={t('booking.method')} hint={t('booking.holdNotice')}>
      {methods.error ? <ErrorBox error={methods.error} /> : null}
      {!pay?.cliq && <div className="space-y-2">
        {methods.data?.map((m) => {
          const I = ICONS[m.method] ?? CreditCard; const busy = checkout.isPending && checkout.variables === m.method;
          return (
            <button key={m.method} className="flex w-full items-center gap-3 rounded-lg border border-zinc-200 p-4 text-start text-sm font-medium transition-colors hover:border-brand-500 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50" disabled={checkout.isPending} onClick={() => checkout.mutate(m.method)}>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800"><I className="h-4 w-4" /></span><span className="flex-1">{label[m.method] ?? m.method}</span>{busy ? <span className="text-xs text-zinc-500">{t('common.loading')}</span> : <ChevronForward className="h-4 w-4 text-zinc-400" />}
            </button>
          );
        })}
      </div>}
      {pay?.cliq && (
        <div className="space-y-4">
          <p className="text-sm">{t('booking.cliqHelp')}</p>
          <div dir="ltr" className="space-y-1 rounded-lg bg-zinc-100 p-4 text-center font-mono dark:bg-zinc-800"><div className="text-lg font-semibold">{pay.cliq.alias}</div><div className="text-sm">{pay.cliq.amount.toFixed(3)} {pay.cliq.currency} · {pay.cliq.reference}</div></div>
          <FileInput accept="image/*,application/pdf" icon="🧾" onFiles={(f) => setFile(f[0] ?? null)} />
          <button className="btn-primary h-11 w-full" disabled={!file || proof.isPending} onClick={() => proof.mutate()}>{proof.isPending ? t('common.loading') : t('booking.uploadProof')}</button>
        </div>
      )}
    </FormSection>
  );
}
const ICONS: Record<string, typeof CreditCard> = { CARD: CreditCard, APPLE_PAY: Smartphone, GOOGLE_PAY: Smartphone, CLIQ: Landmark, CASH_ON_PICKUP: Banknote };
