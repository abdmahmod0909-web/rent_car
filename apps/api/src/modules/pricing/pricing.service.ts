import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BLOCKING_BOOKING_STATUSES, computeQuote, DeliveryNotAvailableError, haversineKm, toFils,
  type DeliveryConfig, type Quote, type QuoteRequest,
} from '@rentgo/shared';
import type { Env } from '../../common/config/env';
import { PrismaService } from '../../common/prisma/prisma.service';
import { feeRules, hiddenStoreIds } from '../../common/store-fees';
import { toDiscountInput } from '../discounts/discounts.service';

const MAX_RENTAL_DAYS = 365;
const START_GRACE_MS = 15 * 60_000; // allow "now" bookings despite clock skew

export interface QuoteResult {
  quote: Quote;
  currency: string;
  /** Amounts are integers in minor units (fils). 1 JOD = 1000. */
  minorUnit: 1000;
  available: boolean;
  unavailableReason?: 'BOOKED' | 'BLOCKED' | 'MAINTENANCE';
  offerId: string | null;
  legs: { handover: boolean; return: boolean };
}

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<Env, true>) {}

  /**
   * The ONE place the server turns a request into money. Bookings call this again at creation time,
   * so the client-side preview can never dictate the price.
   */
  async buildQuote(dto: QuoteRequest, userId?: string): Promise<QuoteResult> {
    if (dto.end <= dto.start) throw new BadRequestException('End must be after start');
    if (dto.start.getTime() < Date.now() - START_GRACE_MS) throw new BadRequestException('Start must be in the future');
    if ((dto.end.getTime() - dto.start.getTime()) / 86_400_000 > MAX_RENTAL_DAYS) throw new BadRequestException(`Maximum rental is ${MAX_RENTAL_DAYS} days`);

    const hidden = await hiddenStoreIds(this.prisma, feeRules(this.config));
    const car = await this.prisma.car.findFirst({
      where: { id: dto.carId, deletedAt: null, store: { status: 'APPROVED', id: { notIn: hidden } } },
      include: { pricing: true, store: { include: { delivery: true } }, discounts: { include: { discount: true } } },
    });
    if (!car || !car.pricing) throw new NotFoundException('Car not found');
    const { store } = car;

    // Delivery legs
    const wantsDelivery = dto.handoverMethod === 'DELIVERY';
    const wantsPickup = dto.returnMethod === 'PICKUP_FROM_CUSTOMER';
    let delivery: { config: DeliveryConfig; distancesKm: number[] } | null = null;
    if (wantsDelivery || wantsPickup) {
      const d = store.delivery;
      if (!d?.enabled || !car.deliveryAllowed) throw new BadRequestException('Delivery is not available for this car');
      const storePos = { lat: store.lat, lng: store.lng };
      const distancesKm: number[] = [];
      if (wantsDelivery) {
        if (!dto.deliveryLocation) throw new BadRequestException('deliveryLocation is required for delivery');
        distancesKm.push(haversineKm(storePos, dto.deliveryLocation));
      }
      if (wantsPickup) {
        const loc = dto.returnLocation ?? dto.deliveryLocation;
        if (!loc) throw new BadRequestException('returnLocation is required for return pickup');
        distancesKm.push(haversineKm(storePos, loc));
      }
      delivery = {
        config: {
          enabled: d.enabled, feeType: d.feeType,
          fixedFee: d.fixedFee ? toFils(d.fixedFee.toString()) : null,
          perKmFee: d.perKmFee ? toFils(d.perKmFee.toString()) : null,
          maxRadiusKm: d.maxRadiusKm,
        },
        distancesKm,
      };
    }

    // Accepted chat offer (final negotiated price)
    let offer: { customSubtotalFils: number | null; discount: { type: 'PERCENTAGE' | 'FIXED'; value: number } | null } | null = null;
    let offerId: string | null = null;
    if (dto.offerId) {
      if (!userId) throw new UnauthorizedException('Sign in to use an offer');
      const o = await this.prisma.offer.findUnique({ where: { id: dto.offerId }, include: { conversation: { select: { customerId: true } } } });
      if (!o || o.carId !== car.id) throw new BadRequestException('Offer does not match this car');
      if (o.conversation.customerId !== userId) throw new ForbiddenException('This offer was not made to you');
      if (o.status !== 'ACCEPTED') throw new BadRequestException('Offer must be accepted first');
      if (o.expiresAt < new Date()) throw new BadRequestException('Offer has expired');
      if (o.startAt.getTime() !== dto.start.getTime() || o.endAt.getTime() !== dto.end.getTime()) throw new BadRequestException('Offer is valid for different dates');
      offerId = o.id;
      offer = {
        customSubtotalFils: o.customPrice ? toFils(o.customPrice.toString()) : null,
        discount: o.discountType && o.discountValue ? { type: o.discountType, value: o.discountType === 'FIXED' ? toFils(o.discountValue.toString()) : Number(o.discountValue) } : null,
      };
    }

    let quote: Quote;
    try {
      quote = computeQuote({
        start: dto.start,
        end: dto.end,
        prices: {
          perDay: toFils(car.pricing.pricePerDay.toString()),
          perWeek: car.pricing.pricePerWeek ? toFils(car.pricing.pricePerWeek.toString()) : null,
          perMonth: car.pricing.pricePerMonth ? toFils(car.pricing.pricePerMonth.toString()) : null,
        },
        discounts: car.discounts.map((cd) => toDiscountInput(cd.discount)),
        promoCode: dto.promoCode,
        taxEnabled: store.taxEnabled,
        taxPercent: Number(store.taxPercent),
        delivery,
        depositFils: car.depositAmount ? toFils(car.depositAmount.toString()) : 0,
        offer,
        platformFeePercent: this.config.get('PLATFORM_FEE_PERCENT', { infer: true }),
        platformFeeBase: this.config.get('PLATFORM_FEE_BASE', { infer: true }),
      });
    } catch (e) {
      if (e instanceof DeliveryNotAvailableError) throw new BadRequestException(e.message);
      throw e;
    }

    const availability = await this.availability(car.id, car.status, dto.start, dto.end);
    return {
      quote,
      currency: this.config.get('DEFAULT_CURRENCY', { infer: true }),
      minorUnit: 1000,
      offerId,
      legs: { handover: wantsDelivery, return: wantsPickup },
      ...availability,
    };
  }

  private async availability(carId: string, status: string, start: Date, end: Date): Promise<Pick<QuoteResult, 'available' | 'unavailableReason'>> {
    if (status === 'MAINTENANCE') return { available: false, unavailableReason: 'MAINTENANCE' };
    const booked = await this.prisma.booking.count({ where: { carId, status: { in: BLOCKING_BOOKING_STATUSES }, startAt: { lt: end }, endAt: { gt: start } } });
    if (booked) return { available: false, unavailableReason: 'BOOKED' };
    const blocked = await this.prisma.carBlockedDate.count({ where: { carId, from: { lt: end }, to: { gt: start } } });
    if (blocked) return { available: false, unavailableReason: 'BLOCKED' };
    return { available: true };
  }
}
