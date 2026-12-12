import type { DeliveryConfig } from './types';

export class DeliveryNotAvailableError extends Error {}

/** Fee in fils for ONE leg (delivery or return pickup). */
export function deliveryFeeForLeg(cfg: DeliveryConfig, distanceKm: number): number {
  if (!cfg.enabled) throw new DeliveryNotAvailableError('Delivery is not enabled');
  if (cfg.maxRadiusKm != null && distanceKm > cfg.maxRadiusKm) {
    throw new DeliveryNotAvailableError('Location is outside the delivery radius');
  }
  switch (cfg.feeType) {
    case 'FREE':
      return 0;
    case 'FIXED':
      return cfg.fixedFee ?? 0;
    case 'PER_KM':
      return Math.round((cfg.perKmFee ?? 0) * distanceKm);
  }
}
