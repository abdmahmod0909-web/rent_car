import { z } from 'zod';

export const createConversationSchema = z
  .object({ carId: z.string().optional(), bookingId: z.string().optional(), storeId: z.string().optional() })
  .refine((v) => v.carId || v.bookingId || v.storeId, { message: 'carId, bookingId or storeId is required' });
export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export const sendMessageSchema = z.object({ body: z.string().trim().min(1).max(4000) });

/** Store → customer: a special price and/or discount for one car and exact dates, valid until it expires. */
export const createOfferSchema = z
  .object({
    carId: z.string(),
    startAt: z.coerce.date(),
    endAt: z.coerce.date(),
    /** Total rental price (JOD, before tax) replacing the computed subtotal. */
    customPrice: z.number().positive().max(1_000_000).optional(),
    discountType: z.enum(['PERCENTAGE', 'FIXED']).optional(),
    discountValue: z.number().positive().max(1_000_000).optional(),
    note: z.string().max(500).optional(),
    expiresInHours: z.number().min(1).max(24 * 14).default(48),
  })
  .superRefine((v, ctx) => {
    if (v.endAt <= v.startAt) ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'endAt must be after startAt' });
    if (v.customPrice == null && v.discountValue == null) ctx.addIssue({ code: 'custom', path: ['customPrice'], message: 'Give a custom price or a discount' });
    if (v.discountValue != null && !v.discountType) ctx.addIssue({ code: 'custom', path: ['discountType'], message: 'discountType is required with discountValue' });
    if (v.discountType === 'PERCENTAGE' && (v.discountValue ?? 0) > 100) ctx.addIssue({ code: 'custom', path: ['discountValue'], message: 'Percentage cannot exceed 100' });
  });
export type CreateOfferInput = z.infer<typeof createOfferSchema>;

/** Customer → store: "can you give me a better price?" */
export const offerRequestSchema = z
  .object({ carId: z.string(), startAt: z.coerce.date(), endAt: z.coerce.date(), note: z.string().max(500).optional() })
  .refine((v) => v.endAt > v.startAt, { message: 'endAt must be after startAt', path: ['endAt'] });

export const reportSchema = z.object({ reason: z.string().min(5).max(2000), conversationId: z.string().optional() });
