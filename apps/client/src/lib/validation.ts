import { tr } from './tr';

/** One problem reported by the API's input check (see ZodPipe). `code` and the limits are missing on older API versions. */
export interface FieldIssue { path: string; message: string; code?: string; type?: string; received?: string; minimum?: number; maximum?: number; inclusive?: boolean }

const FIELD: Record<string, string> = {
  name: 'Name', fullName: 'Full name', phone: 'Phone', email: 'Email', password: 'Password', current: 'Current password', code: 'Verification code', city: 'City', address: 'Address', lat: 'Latitude', lng: 'Longitude',
  commercialRegNumber: 'Commercial registration number', description: 'Description', taxPercent: 'Tax %', contractTemplateHtml: 'Contract',
  brand: 'Brand', model: 'Model', year: 'Year', color: 'Color', plateNumber: 'Plate', transmission: 'Transmission', fuelType: 'Fuel', seats: 'Seats', category: 'Category', mileagePolicy: 'Mileage policy', insuranceInfo: 'Car insurance',
  features: 'Features', depositAmount: 'Refundable deposit', status: 'Status', 'pricing.perDay': 'Price per day', 'pricing.perWeek': 'Price per week', 'pricing.perMonth': 'Price per month',
  fixedFee: 'Delivery fee', perKmFee: 'Fee per km', maxRadiusKm: 'Max radius (km)', value: 'Value', startsAt: 'Start date', endsAt: 'End date', minDays: 'Min days', promoCode: 'Promo code',
  nationalId: 'ID number', licenseNumber: 'Licence number', licenseExpiry: 'Licence expiry', amount: 'Amount (JOD)', reference: 'Transfer reference', reason: 'Reason', resolution: 'Resolution',
};

function problem(i: FieldIssue): string {
  const text = i.type === 'string';
  if (i.code === 'invalid_type') return ['undefined', 'null', 'nan'].includes(i.received ?? '') ? tr('This field is required') : tr('Invalid value');
  if (i.code === 'invalid_enum_value') return tr('Choose a value from the list');
  if (i.code === 'too_small') return text ? (i.minimum === 1 ? tr('This field is required') : tr('At least {{n}} characters', { n: i.minimum! })) : i.inclusive === false ? tr('Must be more than {{n}}', { n: i.minimum! }) : tr('Must be {{n}} or more', { n: i.minimum! });
  if (i.code === 'too_big') return text ? tr('At most {{n}} characters', { n: i.maximum! }) : tr('Must be {{n}} or less', { n: i.maximum! });
  return tr(i.message);
}

/** One line per field: "Phone: Invalid phone number". */
export function validationText(issues: FieldIssue[]): string {
  const first = new Map<string, FieldIssue>();
  for (const i of issues) if (!first.has(i.path)) first.set(i.path, i);
  return [...first.values()].map((i) => { const label = FIELD[i.path]; return i.path ? `${label ? tr(label) : i.path}: ${problem(i)}` : problem(i); }).join('\n');
}

/** Arabic and Persian digits → 0-9, so numbers typed on an Arabic keyboard are accepted. */
export const latinDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf)).replace(/٫/g, '.');
export const cleanPhone = (s: string) => latinDigits(s).replace(/[\s()-]/g, '');
