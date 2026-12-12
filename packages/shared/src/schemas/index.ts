import { z } from 'zod';
import { PHOTO_ANGLES } from '../constants';

const phone = z.string().regex(/^\+?[0-9]{8,15}$/, 'Invalid phone number');

export const registerSchema = z
  .object({
    fullName: z.string().min(2).max(100),
    email: z.string().email().optional(),
    phone: phone.optional(),
    password: z.string().min(8).max(128),
    role: z.enum(['CUSTOMER', 'RENTAL_OWNER']).default('CUSTOMER'),
    locale: z.enum(['en', 'ar']).default('en'),
  })
  .refine((v) => v.email || v.phone, { message: 'Email or phone is required', path: ['email'] });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  identifier: z.string().min(3), // email or phone
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const otpRequestSchema = z.object({ phone });
export const otpVerifySchema = z.object({ phone, code: z.string().length(6) });
export const refreshSchema = z.object({ refreshToken: z.string().min(10) });

export const quoteRequestSchema = z.object({
  carId: z.string(),
  start: z.coerce.date(),
  end: z.coerce.date(),
  promoCode: z.string().optional(),
  offerId: z.string().optional(),
  handoverMethod: z.enum(['STORE_PICKUP', 'DELIVERY']).default('STORE_PICKUP'),
  returnMethod: z.enum(['RETURN_TO_STORE', 'PICKUP_FROM_CUSTOMER']).default('RETURN_TO_STORE'),
  deliveryLocation: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  returnLocation: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
});
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

export const locationPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().optional(),
  speed: z.number().optional(),
  heading: z.number().optional(),
  recordedAt: z.coerce.date(),
});
export const locationBatchSchema = z.object({ points: z.array(locationPointSchema).min(1).max(200) });

export const photoUploadMetaSchema = z.object({
  angle: z.enum(PHOTO_ANGLES),
  phase: z.enum(['HANDOVER', 'RETURN']),
  lat: z.number().optional(),
  lng: z.number().optional(),
  capturedAt: z.coerce.date(),
});

export const customerProfileSchema = z.object({
  nationalId: z.string().min(5).max(30),
  licenseNumber: z.string().min(3).max(30),
  licenseExpiry: z.coerce.date(),
  nationality: z.string().min(2).max(60).optional(),
  dateOfBirth: z.coerce.date().optional(),
});
export type CustomerProfileInput = z.infer<typeof customerProfileSchema>;
