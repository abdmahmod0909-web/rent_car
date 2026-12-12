import { z } from 'zod';
import { BOOKING_STATUSES } from '../constants';
import { quoteRequestSchema } from '../schemas';

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/** Where the customer may drive: a platform city/governorate, or a custom radius around a point. */
export const allowedAreaChoiceSchema = z.union([
  z.object({ areaId: z.string() }),
  z.object({ center: point, radiusKm: z.number().min(1).max(500) }),
]);

export const createBookingSchema = quoteRequestSchema.extend({
  allowedArea: allowedAreaChoiceSchema,
  /** Must be explicitly true: the customer saw the location-tracking consent screen. */
  deliveryAddress: z.string().max(255).optional(),
  returnAddress: z.string().max(255).optional(),
  trackingConsent: z.literal(true, { errorMap: () => ({ message: 'Tracking consent is required' }) }),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const statusChangeSchema = z.object({
  to: z.enum(BOOKING_STATUSES),
  note: z.string().max(500).optional(),
  /** COMPLETED only: amount (JOD) kept from the deposit for damage. */
  depositDeduction: z.number().min(0).optional(),
});
export type StatusChangeInput = z.infer<typeof statusChangeSchema>;

export const signContractSchema = z.object({
  typedName: z.string().min(2).max(100),
  /** data:image/png;base64,… drawn signature */
  signatureImage: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).max(400_000),
  /** The client confirms the customer scrolled to the end of the contract. */
  readToEnd: z.literal(true),
  agreed: z.literal(true),
  /** Hash of the exact contract version shown to the user. Must equal the server's current hash. */
  contentHash: z.string().length(64),
  deviceInfo: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
export type SignContractInput = z.infer<typeof signContractSchema>;

export const reviewSchema = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().max(1000).optional() });
