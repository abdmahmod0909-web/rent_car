import { z } from 'zod';

const money = z.number().min(0).max(1_000_000);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const cancellationTierSchema = z.object({ hoursBefore: z.number().int().min(0), refundPercent: z.number().min(0).max(100) });

export const createStoreSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(2000).optional(),
  phone: z.string().regex(/^\+?[0-9]{8,15}$/, 'Invalid phone number'),
  city: z.string().min(2).max(60),
  address: z.string().min(3).max(255),
  lat,
  lng,
  workingHours: z
    .record(z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']), z.object({ open: z.string(), close: z.string() }).nullable())
    .optional(),
  commercialRegNumber: z.string().min(3).max(60),
  taxEnabled: z.boolean().default(false),
  taxPercent: z.number().min(0).max(100).default(0),
  allowCashOnPickup: z.boolean().default(false),
  contractSource: z.enum(['PLATFORM_DEFAULT', 'STORE_PDF', 'STORE_TEMPLATE']).default('PLATFORM_DEFAULT'),
  contractTemplateHtml: z.string().max(100_000).optional(),
  cancellationPolicy: z.array(cancellationTierSchema).min(1).optional(),
});
export type CreateStoreInput = z.infer<typeof createStoreSchema>;
/** Partial update without defaults, so omitted fields are never overwritten. */
export const updateStoreSchema = z.object(
  Object.fromEntries(Object.entries(createStoreSchema.shape).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])) as {
    [K in keyof typeof createStoreSchema.shape]: z.ZodOptional<(typeof createStoreSchema.shape)[K]>;
  },
);
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;

export const carPricingSchema = z.object({
  perDay: money.positive(),
  perWeek: money.positive().nullable().optional(),
  perMonth: money.positive().nullable().optional(),
});

const carShape = {
  brand: z.string().min(1).max(60),
  model: z.string().min(1).max(60),
  year: z.number().int().min(1990).max(new Date().getFullYear() + 1),
  color: z.string().min(2).max(40),
  plateNumber: z.string().min(2).max(20),
  transmission: z.enum(['AUTOMATIC', 'MANUAL']),
  fuelType: z.enum(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC']),
  seats: z.number().int().min(1).max(15),
  category: z.string().max(40).optional(),
  mileagePolicy: z.string().max(500).optional(),
  dailyKmLimit: z.number().int().positive().nullable().optional(),
  extraKmFee: money.nullable().optional(),
  insuranceInfo: z.string().max(1000).optional(),
  features: z.array(z.string().max(40)).max(30),
  depositAmount: money.nullable().optional(),
  deliveryAllowed: z.boolean(),
  status: z.enum(['AVAILABLE', 'MAINTENANCE']),
  /** Allowed driving areas the store permits for this car. Empty = any active platform area. */
  allowedAreaIds: z.array(z.string()),
  pricing: carPricingSchema,
};
export const carSchema = z.object({
  ...carShape,
  features: carShape.features.default([]),
  deliveryAllowed: carShape.deliveryAllowed.default(true),
  status: carShape.status.default('AVAILABLE'),
  allowedAreaIds: carShape.allowedAreaIds.default([]),
});
export type CarInput = z.infer<typeof carSchema>;
export const updateCarSchema = z.object(
  Object.fromEntries(Object.entries(carShape).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])) as {
    [K in keyof typeof carShape]: z.ZodOptional<(typeof carShape)[K]>;
  },
);
export type UpdateCarInput = z.infer<typeof updateCarSchema>;

export const blockedDateSchema = z
  .object({ from: z.coerce.date(), to: z.coerce.date(), reason: z.string().max(200).optional() })
  .refine((v) => v.to > v.from, { message: 'to must be after from', path: ['to'] });

const boolStr = z.enum(['true', 'false']).transform((v) => v === 'true');
export const carSearchSchema = z.object({
  city: z.string().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  brand: z.string().optional(),
  category: z.string().optional(),
  transmission: z.enum(['AUTOMATIC', 'MANUAL']).optional(),
  fuelType: z.enum(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC']).optional(),
  seats: z.coerce.number().int().min(1).optional(),
  delivery: boolStr.optional(),
  sort: z.enum(['price_asc', 'price_desc', 'newest']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type CarSearchInput = z.infer<typeof carSearchSchema>;

export const storeStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
  reason: z.string().max(500).optional(),
});

export const deliverySettingsSchema = z
  .object({
    enabled: z.boolean(),
    feeType: z.enum(['FREE', 'FIXED', 'PER_KM']),
    fixedFee: money.nullable().optional(),
    perKmFee: money.nullable().optional(),
    maxRadiusKm: z.number().positive().max(1000).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.feeType === 'FIXED' && !(v.fixedFee && v.fixedFee > 0)) ctx.addIssue({ code: 'custom', path: ['fixedFee'], message: 'fixedFee is required' });
    if (v.feeType === 'PER_KM' && !(v.perKmFee && v.perKmFee > 0)) ctx.addIssue({ code: 'custom', path: ['perKmFee'], message: 'perKmFee is required' });
  });
export type DeliverySettingsInput = z.infer<typeof deliverySettingsSchema>;
