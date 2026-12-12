export const ROLES = ['CUSTOMER', 'RENTAL_OWNER', 'PLATFORM_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const BOOKING_STATUSES = [
  'PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'OUT_FOR_DELIVERY',
  'ACTIVE', 'RETURNED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'DISPUTED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Allowed status transitions. Server enforces; client uses it to show valid actions. */
export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING_PAYMENT: ['PENDING_APPROVAL', 'CONFIRMED', 'CANCELLED'],
  PENDING_APPROVAL: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['OUT_FOR_DELIVERY', 'ACTIVE', 'CANCELLED', 'DISPUTED'],
  OUT_FOR_DELIVERY: ['ACTIVE', 'CANCELLED', 'DISPUTED'],
  ACTIVE: ['RETURNED', 'DISPUTED'],
  RETURNED: ['COMPLETED', 'DISPUTED'],
  COMPLETED: ['DISPUTED'],
  CANCELLED: [],
  REJECTED: [],
  DISPUTED: ['COMPLETED', 'CANCELLED'],
};

export const PHOTO_ANGLES = ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'INTERIOR'] as const;
export type PhotoAngle = (typeof PHOTO_ANGLES)[number];

export const SUPPORTED_LOCALES = ['en', 'ar'] as const;
export const DEFAULT_CURRENCY = 'JOD';
/** JOD has 3 decimal places (1 JOD = 1000 fils). */
export const CURRENCY_MINOR_UNITS = 1000;

/** Booking statuses that reserve the car for their date range (availability search and conflict checks). */
export const BLOCKING_BOOKING_STATUSES: BookingStatus[] = [
  'PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'DISPUTED',
];
