import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().default(3000),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  /** 32 bytes as 64 hex chars (AES-256-GCM). Generate: openssl rand -hex 32 */
  FIELD_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'must be 64 hex chars'),
  OTP_DEV_LOG: bool.default('true'), // log OTP codes to console when no SMS provider configured
  SMS_PROVIDER_KEY: z.string().optional(),
  PLATFORM_FEE_PERCENT: z.coerce.number().min(0).max(50).default(3),
  /** total = discounted subtotal + delivery ; subtotal = discounted subtotal. Tax and deposit are never included. */
  PLATFORM_FEE_BASE: z.enum(['total', 'subtotal']).default('total'),
  PLATFORM_ACCOUNT_ID: z.string().optional(),
  DEFAULT_CURRENCY: z.string().default('JOD'),
  DEFAULT_COUNTRY: z.string().default('JO'),
  GOVERNING_LAW: z.string().default('Jordan'),
  TRACKING_INTERVAL_SECONDS: z.coerce.number().int().min(15).default(120),
  LOCATION_RETENTION_DAYS: z.coerce.number().int().min(1).default(90),
  /** Shared secret for hardware GPS trackers (phase 2). Empty = hardware ingest disabled. */
  TRACKER_API_KEY: z.string().optional(),
  /** false = no payment in the app: customers pay the store directly and the store owes the platform its fee. */
  ONLINE_PAYMENTS: bool.default('false'),
  /** A store's cars are hidden while at least STORE_FEE_LIMIT (in DEFAULT_CURRENCY) of unpaid fees is older than STORE_FEE_GRACE_DAYS. */
  STORE_FEE_GRACE_DAYS: z.coerce.number().int().min(1).default(3),
  STORE_FEE_LIMIT: z.coerce.number().positive().default(5),
  PAYMENT_PROVIDER: z.enum(['mock', 'hyperpay', 'paytabs', 'stripe']).default('mock'),
  HYPERPAY_BASE_URL: z.string().default('https://eu-test.oppwa.com'),
  HYPERPAY_ENTITY_ID: z.string().optional(),
  HYPERPAY_ACCESS_TOKEN: z.string().optional(),
  HYPERPAY_WEBHOOK_SECRET: z.string().optional(),
  PAYTABS_BASE_URL: z.string().default('https://secure-jordan.paytabs.com'),
  PAYTABS_PROFILE_ID: z.string().optional(),
  PAYTABS_SERVER_KEY: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** The platform's own CliQ alias, shown to stores that owe fees. */
  CLIQ_ALIAS: z.string().optional(),
  FCM_PROJECT_ID: z.string().optional(),
  FCM_CLIENT_EMAIL: z.string().optional(),
  FCM_PRIVATE_KEY: z.string().optional(),
  /** Brevo (free: 300 emails a day). Needed on Render's free plan, which blocks SMTP. MAIL_FROM must be a sender verified in Brevo. */
  BREVO_API_KEY: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('Rentee <no-reply@rentgo.local>'),
  PDF_RENDERER: z.enum(['pdflib', 'puppeteer']).default('pdflib'),
  API_PUBLIC_URL: z.string().default('http://localhost:3000'),
  /** local = files on disk with signed URLs (dev). cloudinary = private Cloudinary assets. backblaze = private B2 bucket. */
  STORAGE_DRIVER: z.enum(['local', 'cloudinary', 'backblaze']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  /** Optional folder prefix for every asset, e.g. "rentgo". */
  CLOUDINARY_FOLDER: z.string().optional(),
  /** Bucket's S3 endpoint, e.g. https://s3.us-east-005.backblazeb2.com */
  B2_ENDPOINT: z.string().optional(),
  B2_KEY_ID: z.string().optional(),
  B2_APPLICATION_KEY: z.string().optional(),
  B2_BUCKET: z.string().optional(),
  /** Optional folder prefix for every file, e.g. "rentgo". */
  B2_PREFIX: z.string().optional(),
}).superRefine((v, ctx) => {
  if (v.STORAGE_DRIVER === 'cloudinary' && !(v.CLOUDINARY_CLOUD_NAME && v.CLOUDINARY_API_KEY && v.CLOUDINARY_API_SECRET)) {
    ctx.addIssue({ code: 'custom', message: 'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are required when STORAGE_DRIVER=cloudinary', path: ['CLOUDINARY_CLOUD_NAME'] });
  }
  if (v.BREVO_API_KEY && /\.local>?$/.test(v.MAIL_FROM.trim())) {
    ctx.addIssue({ code: 'custom', message: 'set it to the sender address you verified in Brevo, e.g. Rentee <you@example.com>', path: ['MAIL_FROM'] });
  }
  if (v.STORAGE_DRIVER === 'backblaze') {
    for (const k of ['B2_KEY_ID', 'B2_APPLICATION_KEY', 'B2_BUCKET'] as const) {
      if (!v[k]) ctx.addIssue({ code: 'custom', message: 'required when STORAGE_DRIVER=backblaze', path: [k] });
    }
    if (!/^https:\/\/s3\.[^.\/]+\.backblazeb2\.com\/*$/.test(v.B2_ENDPOINT ?? '')) {
      ctx.addIssue({ code: 'custom', message: 'must look like https://s3.<region>.backblazeb2.com', path: ['B2_ENDPOINT'] });
    }
  }
});
export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const r = envSchema.safeParse(raw);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${msg}`);
  }
  return r.data;
}

/** "15m" | "30d" | "12h" | "45s" → milliseconds */
export function durationToMs(v: string): number {
  const m = /^(\d+)\s*([smhd])$/.exec(v.trim());
  if (!m) throw new Error(`Invalid duration: ${v}`);
  const n = Number(m[1]);
  return n * { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
}
