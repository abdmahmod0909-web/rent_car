import { useState } from 'react';
import FileInput from '../../components/FileInput';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { fmtDate } from '../../lib/date';
import { ArrowForward } from '../../components/Icon';
import { Empty, ErrorBox, Field, Modal, RowMenu, Spinner, StatusBadge, Table } from '../../components/ui';
import { tr, trEnum } from '../../lib/tr';
import { Plus } from 'lucide-react';
import CarCard from '../../components/CarCard';

/** RENTED is set by the booking, never by hand. */
const EDITABLE_STATUS = ['AVAILABLE', 'MAINTENANCE'];
const APPLIES: Record<string, () => string> = { ALL: () => tr('All durations'), DAY: () => tr('Daily price'), WEEK: () => tr('Weekly price'), MONTH: () => tr('Monthly price') };
const blankCar = { brand: '', model: '', year: String(new Date().getFullYear()), color: '', plateNumber: '', transmission: 'AUTOMATIC', fuelType: 'PETROL', seats: '5', category: '', mileagePolicy: '', insuranceInfo: '', hasDeposit: false, depositAmount: '', features: '', perDay: '', perWeek: '', perMonth: '', deliveryAllowed: true, status: 'AVAILABLE', allowedAreaIds: [] as string[], discountIds: [] as string[] };

export default function Cars() {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<any | null>(null);
  const [sp, setSp] = useSearchParams();
  const tab: 'cars' | 'discounts' = sp.get('tab') === 'discounts' ? 'discounts' : 'cars';
  const setTab = (v: 'cars' | 'discounts') => setSp(v === 'cars' ? {} : { tab: v });
  const cars = useQuery({ queryKey: ['my-cars'], queryFn: async () => (await api.get('/cars/mine')).data as any[] });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-2"><button className={tab === 'cars' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('cars')}>{t('nav.cars')}</button><button className={tab === 'discounts' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('discounts')}>{t('nav.discounts')}</button></div>
        {tab === 'cars' && <button className="btn-primary" onClick={() => setEditing({})}><Plus className="h-4 w-4" />{t('owner.addCar')}</button>}
      </div>
      {tab === 'discounts' && <DiscountsTab />}
      {tab === 'cars' && <>
        {cars.isLoading && <Spinner />}
        {!!cars.error && <ErrorBox error={cars.error} />}
        {cars.data && !cars.data.length && <Empty />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cars.data?.map((c, i) => (
            <CarCard key={c.id} c={{ ...c, store: undefined }} index={i}
              status={<StatusBadge status={c.status} />}
              footer={<button className="btn-ghost h-8 px-3 text-xs" onClick={() => setEditing(c)}>{t('common.edit')}</button>} />
          ))}
        </div>
      </>}
      {editing && <CarForm car={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CarForm({ car, onClose }: { car: any; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isNew = !car.id;
  const [f, setF] = useState<any>(isNew ? blankCar : {
    ...blankCar, ...car, year: String(car.year), seats: String(car.seats), category: car.category ?? '', mileagePolicy: car.mileagePolicy ?? '', insuranceInfo: car.insuranceInfo ?? '',
    hasDeposit: Number(car.depositAmount) > 0, depositAmount: Number(car.depositAmount) > 0 ? car.depositAmount : '', features: (car.features ?? []).join(', '), perDay: car.pricing?.pricePerDay ?? '', perWeek: car.pricing?.pricePerWeek ?? '', perMonth: car.pricing?.pricePerMonth ?? '',
    allowedAreaIds: car.allowedAreaIds ?? [], discountIds: (car.discounts ?? []).map((d: any) => d.id),
  });
  const [files, setFiles] = useState<File[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [discModal, setDiscModal] = useState(false);
  const discounts = useQuery({ queryKey: ['discounts'], queryFn: async () => (await api.get('/discounts')).data as any[] });
  const areas = useQuery({ queryKey: ['areas'], queryFn: async () => (await api.get('/areas')).data as any[] });
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const num = (v: string) => (v === '' ? null : Number(v));
  const toggle = (k: 'allowedAreaIds' | 'discountIds', id: string) => setF({ ...f, [k]: f[k].includes(id) ? f[k].filter((x: string) => x !== id) : [...f[k], id] });

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        brand: f.brand, model: f.model, year: Number(f.year), color: f.color, plateNumber: f.plateNumber, transmission: f.transmission, fuelType: f.fuelType, seats: Number(f.seats),
        category: f.category || undefined, mileagePolicy: f.mileagePolicy || undefined, insuranceInfo: f.insuranceInfo || undefined, depositAmount: f.hasDeposit ? Number(f.depositAmount) : null,
        features: String(f.features).split(',').map((s) => s.trim()).filter(Boolean), deliveryAllowed: f.deliveryAllowed, ...(EDITABLE_STATUS.includes(f.status) && { status: f.status }), allowedAreaIds: f.allowedAreaIds,
        pricing: { perDay: Number(f.perDay), perWeek: num(String(f.perWeek)), perMonth: num(String(f.perMonth)) },
      };
      const r = isNew ? await api.post('/cars/mine', body) : await api.patch(`/cars/mine/${car.id}`, body);
      const id = r.data.id ?? car.id;
      await api.put(`/cars/mine/${id}/discounts`, { discountIds: f.discountIds });
      for (const file of files) { const fd = new FormData(); fd.append('file', file); await api.post(`/cars/mine/${id}/images`, fd); }
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['my-cars'] }); onClose(); }, onError: setErr,
  });
  const remove = useMutation({ mutationFn: () => api.delete(`/cars/mine/${car.id}`), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['my-cars'] }); onClose(); }, onError: setErr });
  const delImg = useMutation({ mutationFn: (imageId: string) => api.delete(`/cars/mine/${car.id}/images/${imageId}`), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['my-cars'] }); onClose(); } });

  return (
    <Modal open onClose={onClose} title={t('owner.carForm')}>
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {!!err && <div className="col-span-2"><ErrorBox error={err} /></div>}
        <Field label={tr("Brand")}><input className="input" value={f.brand} onChange={set('brand')} required /></Field>
        <Field label={tr("Model")}><input className="input" value={f.model} onChange={set('model')} required /></Field>
        <Field label={tr("Year")}><input className="input" type="number" value={f.year} onChange={set('year')} required /></Field>
        <Field label={tr("Color")}><input className="input" value={f.color} onChange={set('color')} required /></Field>
        <Field label={tr("Plate")}><input className="input" value={f.plateNumber} onChange={set('plateNumber')} required /></Field>
        <Field label={tr("Category")}><input className="input" value={f.category} onChange={set('category')} placeholder={tr("economy, suv…")} /></Field>
        <Field label={t('browse.transmission')}><select className="input" value={f.transmission} onChange={set('transmission')}>{['AUTOMATIC', 'MANUAL'].map((x) => <option key={x} value={x}>{trEnum(x)}</option>)}</select></Field>
        <Field label={t('browse.fuel')}><select className="input" value={f.fuelType} onChange={set('fuelType')}>{['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC'].map((x) => <option key={x} value={x}>{trEnum(x)}</option>)}</select></Field>
        <Field label={t('browse.seats')}><input className="input" type="number" value={f.seats} onChange={set('seats')} /></Field>
        <Field label={t('common.status')}><select className="input" value={f.status} disabled={!EDITABLE_STATUS.includes(f.status)} onChange={set('status')}>{[...EDITABLE_STATUS, ...(EDITABLE_STATUS.includes(f.status) ? [] : [f.status])].map((x) => <option key={x} value={x}>{trEnum(x)}</option>)}</select></Field>
        <Field label={`${t('common.price')} / ${t('common.day')}`}><input className="input" type="number" step="0.001" value={f.perDay} onChange={set('perDay')} required /></Field>
        <Field label={`${t('common.price')} / ${t('common.week')}`}><input className="input" type="number" step="0.001" value={f.perWeek} onChange={set('perWeek')} /></Field>
        <Field label={`${t('common.price')} / ${t('common.month')}`}><input className="input" type="number" step="0.001" value={f.perMonth} onChange={set('perMonth')} /></Field>
        <div className="col-span-2 space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={f.hasDeposit} onChange={set('hasDeposit')} />{tr('Ask the customer for a refundable deposit (optional)')}</label>
          {f.hasDeposit && <Field label={`${t('common.deposit')} (${tr('JOD')})`}><input className="input" type="number" min={0.001} step="0.001" value={f.depositAmount} onChange={set('depositAmount')} required /></Field>}
        </div>
        <div className="col-span-2"><Field label={t('car.features')}><input className="input" value={f.features} onChange={set('features')} placeholder={tr("A/C, Bluetooth")} /></Field></div>
        <div className="col-span-2"><Field label={t('car.mileage')}><input className="input" value={f.mileagePolicy} onChange={set('mileagePolicy')} /></Field></div>
        <div className="col-span-2"><Field label={t('car.insurance')}><input className="input" value={f.insuranceInfo} onChange={set('insuranceInfo')} /></Field></div>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.deliveryAllowed} onChange={set('deliveryAllowed')} />{t('owner.deliveryEnabled')}</label>

        <fieldset className="col-span-2 space-y-1"><legend className="label">{t('admin.areas')}</legend>
          <div className="flex flex-wrap gap-2">{areas.data?.map((a) => <label key={a.id} className="badge cursor-pointer"><input type="checkbox" className="me-1" checked={f.allowedAreaIds.includes(a.id)} onChange={() => toggle('allowedAreaIds', a.id)} />{a.nameEn}</label>)}</div></fieldset>

        <fieldset className="col-span-2 space-y-1"><legend className="label">{t('owner.linkDiscounts')}</legend>
          <div className="flex flex-wrap items-center gap-2">
            {discounts.data?.map((d) => <label key={d.id} className="badge cursor-pointer"><input type="checkbox" className="me-1" checked={f.discountIds.includes(d.id)} onChange={() => toggle('discountIds', d.id)} />{d.name} ({d.type === 'PERCENTAGE' ? `${Number(d.value)}%` : `${Number(d.value)} JOD`})</label>)}
            <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setDiscModal(true)}>+ {t('owner.newDiscount')}</button>
          </div></fieldset>

        {!isNew && <div className="col-span-2 flex gap-2 overflow-x-auto">{car.images?.map((i: any) => <div key={i.id} className="relative"><img src={i.url} className="h-16 w-24 rounded object-cover" alt="" /><button type="button" className="absolute end-0 top-0 rounded bg-black/60 px-1 text-white" onClick={() => delImg.mutate(i.id)}>×</button></div>)}</div>}
        <div className="col-span-2"><Field label={tr("Images")}><FileInput multiple accept="image/*" icon="🖼️" hint={tr("JPG / PNG / WebP — first image is the cover")} onFiles={setFiles} /></Field></div>

        <button className="btn-primary" disabled={save.isPending}>{t('common.save')}</button>
        {!isNew ? <button type="button" className="btn-danger" onClick={() => confirm(t('common.delete') + '?') && remove.mutate()}>{t('common.delete')}</button> : <span />}
      </form>
      <DiscountModal open={discModal} onClose={() => setDiscModal(false)} onCreated={(id) => { setF((p: any) => ({ ...p, discountIds: [...p.discountIds, id] })); setDiscModal(false); }} />
    </Modal>
  );
}

/** Inline "Create new discount" used from the car form (and the discounts tab). */
function DiscountModal({ open, onClose, onCreated, discount }: { open: boolean; onClose: () => void; onCreated?: (id: string) => void; discount?: any }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [err, setErr] = useState<unknown>(null);
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState<any>(discount ? { name: discount.name, type: discount.type, value: String(Number(discount.value)), startsAt: discount.startsAt.slice(0, 10), endsAt: discount.endsAt.slice(0, 10), minDays: String(discount.minDays), appliesTo: discount.appliesTo, promoCode: discount.promoCode ?? '', stackable: discount.stackable, active: discount.active } : { name: '', type: 'PERCENTAGE', value: '', startsAt: today, endsAt: '', minDays: '1', appliesTo: 'ALL', promoCode: '', stackable: false, active: true });
  const save = useMutation({
    mutationFn: async () => {
      const body = { name: f.name, type: f.type, value: Number(f.value), startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(`${f.endsAt}T23:59:59`).toISOString(), minDays: Number(f.minDays), appliesTo: f.appliesTo, stackable: f.stackable, active: f.active, ...(f.promoCode && { promoCode: f.promoCode }) };
      return (discount ? await api.patch(`/discounts/${discount.id}`, body) : await api.post('/discounts', body)).data;
    },
    onSuccess: (d) => { void qc.invalidateQueries({ queryKey: ['discounts'] }); onCreated?.(d.id); onClose(); }, onError: setErr,
  });
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <Modal open={open} onClose={onClose} title={t('owner.newDiscount')}>
      <div className="grid grid-cols-2 gap-3">
        {!!err && <div className="col-span-2"><ErrorBox error={err} /></div>}
        <div className="col-span-2"><Field label={t('common.name')}><input className="input" value={f.name} onChange={set('name')} /></Field></div>
        <Field label={tr("Type")}><select className="input" value={f.type} onChange={set('type')}><option value="PERCENTAGE">%</option><option value="FIXED">JOD</option></select></Field>
        <Field label={tr("Value")}><input className="input" type="number" step="0.001" value={f.value} onChange={set('value')} /></Field>
        <Field label={t('common.from')}><input className="input" type="date" value={f.startsAt} onChange={set('startsAt')} /></Field>
        <Field label={t('common.to')}><input className="input" type="date" value={f.endsAt} onChange={set('endsAt')} /></Field>
        <Field label={tr("Min days")}><input className="input" type="number" min={1} value={f.minDays} onChange={set('minDays')} /></Field>
        <Field label={tr("Applies to")}><select className="input" value={f.appliesTo} onChange={set('appliesTo')}>{['ALL', 'DAY', 'WEEK', 'MONTH'].map((x) => <option key={x} value={x}>{APPLIES[x]!()}</option>)}</select></Field>
        <div className="col-span-2"><Field label={t('car.promo')}><input className="input" value={f.promoCode} onChange={set('promoCode')} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.stackable} onChange={set('stackable')} />{tr("Stackable")}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={set('active')} />{tr("Active")}</label>
        <button className="btn-primary col-span-2" disabled={!f.name || !f.value || !f.endsAt || save.isPending} onClick={() => save.mutate()}>{t('common.save')}</button>
      </div>
    </Modal>
  );
}

function DiscountsTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<any | null | false>(false);
  const q = useQuery({ queryKey: ['discounts'], queryFn: async () => (await api.get('/discounts')).data as any[] });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/discounts/${id}`), onSuccess: () => void qc.invalidateQueries({ queryKey: ['discounts'] }) });
  return (
    <div className="space-y-3">
      <button className="btn-primary" onClick={() => setEdit(null)}><Plus className="h-4 w-4" /> {t('owner.newDiscount')}</button>
      {q.isLoading && <Spinner />}
      <Table rows={q.data ?? []} cols={[
        { head: t('common.name'), cell: (d) => d.name },
        { head: tr('Value'), cell: (d) => (d.type === 'PERCENTAGE' ? `${Number(d.value)}%` : `${Number(d.value).toFixed(3)} JOD`) },
        { head: tr('Period'), cell: (d) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><bdi>{fmtDate(d.startsAt)}</bdi><ArrowForward className="h-3 w-3" /><bdi>{fmtDate(d.endsAt)}</bdi></span> },
        { head: t('car.promo'), cell: (d) => d.promoCode ?? '—' },
        { head: t('common.actions'), cell: (d) => <RowMenu items={[{ label: t('common.edit'), onClick: () => setEdit(d) }, { label: t('common.delete'), tone: 'danger', onClick: () => del.mutate(d.id) }]} /> },
      ]} />
      {edit !== false && <DiscountModal key={edit?.id ?? 'new'} open onClose={() => setEdit(false)} discount={edit ?? undefined} />}
    </div>
  );
}
