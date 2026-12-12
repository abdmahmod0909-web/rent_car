import { BOOKING_TRANSITIONS, type BookingStatus } from '@rentgo/shared';

export type ActorKind = 'CUSTOMER' | 'OWNER' | 'ADMIN' | 'SYSTEM';

const LIVE: BookingStatus[] = ['CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED'];

/** Who may move a booking from one status to another. The generic machine is BOOKING_TRANSITIONS in @rentgo/shared. */
export function canTransition(actor: ActorKind, from: BookingStatus, to: BookingStatus, handover: 'STORE_PICKUP' | 'DELIVERY'): boolean {
  if (!BOOKING_TRANSITIONS[from].includes(to)) return false;
  if (actor === 'ADMIN') return true;
  if (to === 'ACTIVE' && handover === 'DELIVERY' && from !== 'OUT_FOR_DELIVERY') return false; // must go out for delivery first
  if (to === 'OUT_FOR_DELIVERY' && handover !== 'DELIVERY') return false;

  if (actor === 'SYSTEM') return from === 'PENDING_PAYMENT' && (to === 'PENDING_APPROVAL' || to === 'CANCELLED');
  if (to === 'DISPUTED') return LIVE.includes(from); // either party can open a dispute

  if (actor === 'CUSTOMER') return to === 'CANCELLED' && ['PENDING_PAYMENT', 'PENDING_APPROVAL', 'CONFIRMED'].includes(from);

  // OWNER
  switch (from) {
    case 'PENDING_APPROVAL': return to === 'CONFIRMED' || to === 'REJECTED' || to === 'CANCELLED';
    case 'CONFIRMED': return to === 'OUT_FOR_DELIVERY' || to === 'ACTIVE' || to === 'CANCELLED';
    case 'OUT_FOR_DELIVERY': return to === 'ACTIVE' || to === 'CANCELLED';
    case 'ACTIVE': return to === 'RETURNED';
    case 'RETURNED': return to === 'COMPLETED';
    default: return false;
  }
}

/** Valid next statuses for the UI to show as buttons. */
export function nextStatuses(actor: ActorKind, from: BookingStatus, handover: 'STORE_PICKUP' | 'DELIVERY'): BookingStatus[] {
  return BOOKING_TRANSITIONS[from].filter((to) => canTransition(actor, from, to, handover));
}
