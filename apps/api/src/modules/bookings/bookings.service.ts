import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { Prisma, Role } from '@prisma/client';
import { randomInt } from 'crypto';
import {
  BLOCKING_BOOKING_STATUSES, cancellationRefund, filsToDecimalString, PHOTO_ANGLES, toFils,
  type AreaDefinition, type BookingStatus, type CreateBookingInput,
} from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ContractsService } from '../contracts/contracts.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PricingService } from '../pricing/pricing.service';
import { ActorKind, canTransition, nextStatuses } from './booking-rules';

const HOLD_MINUTES = 30; // a booking that was started but not sent to the store holds the car this long
export const BOOKING_STATUS_CHANGED = 'booking.status.changed';

export interface StatusChangedEvent {
  bookingId: string; from: BookingStatus; to: BookingStatus; actorId: string | null; actor: ActorKind;
  /** Rental amount to refund (fils) for CANCELLED/REJECTED; the whole deposit is always refunded too. */
  refundFils?: number;
  depositDeductionFils?: number;
}
export interface Actor { id: string; role: Role }
export interface Meta { ip: string; userAgent: string }

const detailInclude = {
  car: { include: { images: { orderBy: { position: 'asc' as const }, take: 1 } } },
  store: true,
  customer: { select: { id: true, fullName: true, phone: true, email: true } },
  priceBreakdown: true,
  statusHistory: { orderBy: { createdAt: 'asc' as const } },
  payments: { select: { id: true, method: true, status: true, amount: true, createdAt: true } },
  dispute: true,
  contract: { select: { id: true, contentHash: true, signatures: { select: { signerRole: true, signedAt: true } } } },
} satisfies Prisma.BookingInclude;

@Injectable()
export class BookingsService {
  private readonly log = new Logger(BookingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly contracts: ContractsService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
    private readonly config: ConfigService,
  ) {}

  // ───────────────────────── create ─────────────────────────

  async create(userId: string, dto: CreateBookingInput) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { customerProfile: true } });
    if (user.role !== 'CUSTOMER') throw new ForbiddenException('Only customers can book');
    if (!user.phone) throw new BadRequestException({ code: 'PHONE_REQUIRED', message: 'Add your phone number first, so the store can reach you' });
    if (!user.emailVerified && !user.phoneVerified) throw new BadRequestException({ code: 'CONTACT_NOT_VERIFIED', message: 'Verify your email first' });
    const p = user.customerProfile;
    if (!p?.nationalIdEnc || !p.licenseNumberEnc || !p.licenseExpiry || !p.idDocumentKey || !p.licenseDocumentKey) {
      throw new BadRequestException({ code: 'PROFILE_INCOMPLETE', message: 'Add your ID, driving license and photos of both before booking' });
    }
    if (p.licenseExpiry < dto.end) throw new BadRequestException({ code: 'LICENSE_EXPIRES', message: 'Your driving license expires before the rental ends' });

    const q = await this.pricing.buildQuote(dto, userId);
    if (!q.available) throw new ConflictException({ code: 'UNAVAILABLE', message: 'The car is not available for these dates', reason: q.unavailableReason });

    const car = await this.prisma.car.findUniqueOrThrow({ where: { id: dto.carId }, include: { allowedAreas: true } });
    const { area, areaId } = await this.resolveArea(dto.allowedArea, car.allowedAreas.map((a) => a.areaId));
    const bd = q.quote;
    const d = (fils: number) => filsToDecimalString(fils);

    const booking = await this.prisma.$transaction(async (tx) => {
      // Serialise concurrent bookings of the same car, then re-check for overlaps under the lock.
      await tx.$queryRaw`SELECT id FROM "Car" WHERE id = ${dto.carId} FOR UPDATE`;
      const clash = await tx.booking.count({ where: { carId: dto.carId, status: { in: BLOCKING_BOOKING_STATUSES }, startAt: { lt: dto.end }, endAt: { gt: dto.start } } });
      const blocked = await tx.carBlockedDate.count({ where: { carId: dto.carId, from: { lt: dto.end }, to: { gt: dto.start } } });
      if (clash || blocked) throw new ConflictException({ code: 'UNAVAILABLE', message: 'The car was just booked by someone else' });

      if (q.offerId) {
        const used = await tx.offer.updateMany({ where: { id: q.offerId, status: 'ACCEPTED' }, data: { status: 'USED' } });
        if (!used.count) throw new ConflictException('This offer was already used');
      }
      const b = await tx.booking.create({
        data: {
          reference: await this.reference(tx), customerId: userId, storeId: car.storeId, carId: car.id,
          status: 'PENDING_PAYMENT', startAt: dto.start, endAt: dto.end, expiresAt: new Date(Date.now() + HOLD_MINUTES * 60_000),
          handoverMethod: dto.handoverMethod, returnMethod: dto.returnMethod,
          deliveryLat: dto.deliveryLocation?.lat, deliveryLng: dto.deliveryLocation?.lng, deliveryAddress: dto.deliveryAddress,
          returnLat: (dto.returnLocation ?? (dto.returnMethod === 'PICKUP_FROM_CUSTOMER' ? dto.deliveryLocation : undefined))?.lat,
          returnLng: (dto.returnLocation ?? (dto.returnMethod === 'PICKUP_FROM_CUSTOMER' ? dto.deliveryLocation : undefined))?.lng,
          returnAddress: dto.returnAddress ?? (dto.returnMethod === 'PICKUP_FROM_CUSTOMER' ? dto.deliveryAddress : undefined),
          allowedAreaId: areaId, allowedPolygon: area as unknown as Prisma.InputJsonValue, trackingConsentAt: new Date(),
          offerId: q.offerId, promoCode: dto.promoCode?.toUpperCase(),
          priceBreakdown: {
            create: {
              days: bd.days, months: bd.months, weeks: bd.weeks, extraDays: bd.extraDays,
              subtotal: d(bd.subtotal), discountTotal: d(bd.discountTotal), discountsApplied: bd.discountsApplied as unknown as Prisma.InputJsonValue,
              taxPercent: bd.taxPercent, taxAmount: d(bd.taxAmount), deliveryFee: d(bd.deliveryFee), depositAmount: d(bd.deposit),
              total: d(bd.total), platformFeePercent: bd.platformFeePercent, platformFeeAmount: d(bd.platformFeeAmount), storeNet: d(bd.storeNet), currency: q.currency,
            },
          },
          statusHistory: { create: { to: 'PENDING_PAYMENT', actorId: userId, note: 'Booking created' } },
        },
      });
      return b;
    });

    await this.contracts.generateForBooking(booking.id);
    return this.detail(booking.id, { id: userId, role: 'CUSTOMER' });
  }

  private async resolveArea(choice: CreateBookingInput['allowedArea'], carAreaIds: string[]) {
    if ('areaId' in choice) {
      const a = await this.prisma.allowedArea.findFirst({ where: { id: choice.areaId, active: true } });
      if (!a) throw new BadRequestException('Unknown area');
      if (carAreaIds.length && !carAreaIds.includes(a.id)) throw new BadRequestException('This car is not allowed in that area');
      let def: AreaDefinition;
      if (a.type === 'CITY' && a.polygon) def = { kind: 'polygon', geometry: a.polygon as never };
      else if (a.centerLat != null && a.centerLng != null && a.radiusKm) def = { kind: 'radius', center: { lat: a.centerLat, lng: a.centerLng }, radiusKm: a.radiusKm };
      else throw new BadRequestException('Area has no geometry');
      return { areaId: a.id, area: { ...def, label: a.nameEn } };
    }
    if (carAreaIds.length) throw new BadRequestException('This car can only be driven in the areas the store allows');
    return {
      areaId: null,
      area: { kind: 'radius' as const, center: choice.center, radiusKm: choice.radiusKm, label: `${choice.radiusKm} km around ${choice.center.lat.toFixed(4)}, ${choice.center.lng.toFixed(4)}` },
    };
  }

  private async reference(tx: Prisma.TransactionClient): Promise<string> {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < 5; i++) {
      const ref = `RG-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Array.from({ length: 4 }, () => A[randomInt(A.length)]).join('')}`;
      if (!(await tx.booking.findUnique({ where: { reference: ref }, select: { id: true } }))) return ref;
    }
    throw new Error('Could not allocate booking reference');
  }

  // ───────────────────────── read ─────────────────────────

  async actorKind(bookingId: string, actor: Actor): Promise<ActorKind> {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { customerId: true, store: { select: { ownerId: true } } } });
    if (!b) throw new NotFoundException('Booking not found');
    if (actor.role === 'PLATFORM_ADMIN') return 'ADMIN';
    if (b.customerId === actor.id) return 'CUSTOMER';
    if (b.store.ownerId === actor.id) return 'OWNER';
    throw new NotFoundException('Booking not found'); // 404, never reveal other people's bookings
  }

  async detail(bookingId: string, actor: Actor) {
    const kind = await this.actorKind(bookingId, actor);
    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: detailInclude });
    const { store, customer, car, contract, ...rest } = b;
    return {
      ...rest,
      allowedPolygon: undefined,
      area: (b.allowedPolygon as { label?: string } | null)?.label ?? null,
      car: { id: car.id, brand: car.brand, model: car.model, year: car.year, color: car.color, plateNumber: car.plateNumber, seats: car.seats, transmission: car.transmission, imageKey: car.images[0]?.fileKey ?? null },
      store: { id: store.id, name: store.name, phone: store.phone, address: store.address, city: store.city, lat: store.lat, lng: store.lng, ownerId: store.ownerId, allowCashOnPickup: store.allowCashOnPickup },
      customer: kind === 'CUSTOMER' ? customer : { id: customer.id, fullName: customer.fullName, phone: customer.phone, email: customer.email },
      contract: contract && { id: contract.id, contentHash: contract.contentHash, customerSigned: contract.signatures.some((s) => s.signerRole === 'CUSTOMER'), ownerSigned: contract.signatures.some((s) => s.signerRole === 'RENTAL_OWNER') },
      viewerRole: kind,
      nextStatuses: nextStatuses(kind, b.status, b.handoverMethod),
    };
  }

  async listMine(userId: string, q: { status?: BookingStatus; page: number; pageSize: number }) {
    return this.list({ customerId: userId, ...(q.status && { status: q.status }) }, q);
  }

  async listForStore(userId: string, q: { status?: BookingStatus; from?: Date; to?: Date; page: number; pageSize: number }) {
    return this.list({ store: { ownerId: userId }, ...(q.status && { status: q.status }), ...((q.from || q.to) && { startAt: { ...(q.from && { gte: q.from }), ...(q.to && { lte: q.to }) } }) }, q);
  }

  private async list(where: Prisma.BookingWhereInput, q: { page: number; pageSize: number }) {
    const [total, rows] = await Promise.all([
      this.prisma.booking.count({ where }),
      this.prisma.booking.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: { car: { select: { brand: true, model: true, year: true } }, store: { select: { id: true, name: true } }, customer: { select: { id: true, fullName: true } }, priceBreakdown: { select: { total: true, currency: true } } },
      }),
    ]);
    return { items: rows, total, page: q.page, pageSize: q.pageSize };
  }

  // ───────────────────────── status machine ─────────────────────────

  async transition(
    bookingId: string, to: BookingStatus, actor: Actor | 'SYSTEM',
    opts: { note?: string; depositDeduction?: number; refundOverrideFils?: number; meta?: Meta } = {},
  ) {
    const kind: ActorKind = actor === 'SYSTEM' ? 'SYSTEM' : await this.actorKind(bookingId, actor);
    const b = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId }, include: { store: { include: { owner: { select: { id: true, fullName: true } } } }, priceBreakdown: true, car: true },
    });
    const from = b.status;
    if (!canTransition(kind, from, to, b.handoverMethod)) {
      throw new BadRequestException(`${kind.toLowerCase()} cannot change a booking from ${from} to ${to}`);
    }

    // preconditions
    if (to === 'ACTIVE') {
      if (!(await this.hasPhotoSet(bookingId, 'HANDOVER', 'CUSTOMER'))) {
        throw new BadRequestException({ code: 'PHOTOS_REQUIRED', message: 'The customer must take all 5 handover photos in the app first' });
      }
      if (!(await this.isSecured(bookingId, b.paymentMethod))) throw new BadRequestException('The booking request was not completed');
    }
    if (to === 'RETURNED' && !((await this.hasPhotoSet(bookingId, 'RETURN', 'CUSTOMER')) || (await this.hasPhotoSet(bookingId, 'RETURN', 'STORE')))) {
      throw new BadRequestException({ code: 'PHOTOS_REQUIRED', message: 'The 5 return photos are required first' });
    }
    const depositFils = b.priceBreakdown ? toFils(b.priceBreakdown.depositAmount.toString()) : 0;
    const deductionFils = Math.round((opts.depositDeduction ?? 0) * 1000);
    if (deductionFils > depositFils) throw new BadRequestException('Deduction cannot exceed the deposit');

    // refund for cancellations
    let refundFils: number | undefined;
    if (to === 'CANCELLED' || to === 'REJECTED') {
      const total = b.priceBreakdown ? toFils(b.priceBreakdown.total.toString()) : 0;
      const customerInitiated = kind === 'CUSTOMER';
      const hours = (b.startAt.getTime() - Date.now()) / 3_600_000;
      refundFils = opts.refundOverrideFils != null ? Math.min(opts.refundOverrideFils, total) : customerInitiated && from !== 'PENDING_PAYMENT'
        ? cancellationRefund(total, hours, (b.store.cancellationPolicy as never) ?? undefined)
        : total; // store/admin/system cancellations and rejections refund everything
    }

    const now = new Date();
    const data: Prisma.BookingUpdateManyMutationInput = { status: to };
    if (to === 'ACTIVE') Object.assign(data, { activatedAt: now, geofenceState: null, lastPointAt: null, trackingLost: false });
    if (to === 'RETURNED') data.actualReturnAt = now;
    if (to === 'COMPLETED' && deductionFils) data.depositDeduction = filsToDecimalString(deductionFils);
    if (to === 'CANCELLED') Object.assign(data, { cancelledAt: now, cancelReason: opts.note ?? null });
    if (to === 'REJECTED') data.rejectionReason = opts.note ?? null;

    const updated = await this.prisma.booking.updateMany({ where: { id: bookingId, status: from }, data });
    if (!updated.count) throw new ConflictException('The booking was changed by someone else; reload');
    await this.prisma.bookingStatusHistory.create({ data: { bookingId, from, to, actorId: actor === 'SYSTEM' ? null : actor.id, note: opts.note } });

    if (to === 'ACTIVE') await this.prisma.car.update({ where: { id: b.carId }, data: { status: 'RENTED' } });
    if (to === 'RETURNED' || to === 'CANCELLED' || to === 'REJECTED') await this.prisma.car.updateMany({ where: { id: b.carId, status: 'RENTED' }, data: { status: 'AVAILABLE' } });
    if (to === 'CONFIRMED' && actor !== 'SYSTEM') {
      await this.contracts.ownerCountersign(bookingId, { id: b.store.owner.id, fullName: b.store.owner.fullName }, opts.meta ?? { ip: '', userAgent: 'rentgo-api' });
    }
    if ((to === 'CANCELLED' || to === 'REJECTED') && b.offerId) {
      // give a still-valid offer back so the customer can book again
      await this.prisma.offer.updateMany({ where: { id: b.offerId, status: 'USED', expiresAt: { gt: now } }, data: { status: 'ACCEPTED' } });
    }

    const ev: StatusChangedEvent = { bookingId, from, to, actorId: actor === 'SYSTEM' ? null : actor.id, actor: kind, refundFils, depositDeductionFils: deductionFils || undefined };
    await this.events.emitAsync(BOOKING_STATUS_CHANGED, ev); // payments/tracking listeners run before we respond
    await this.notifyParties(b, kind, from, to);
    return this.detail(bookingId, actor === 'SYSTEM' ? { id: b.customerId, role: 'CUSTOMER' } : actor);
  }

  private async hasPhotoSet(bookingId: string, phase: 'HANDOVER' | 'RETURN', takenBy: 'CUSTOMER' | 'STORE') {
    const rows = await this.prisma.conditionPhoto.findMany({ where: { bookingId, phase, takenBy }, select: { angle: true } });
    return PHOTO_ANGLES.every((a) => rows.some((r) => r.angle === a));
  }

  /** Payment is settled between customer and store (CASH_ON_PICKUP), or was captured online. */
  private async isSecured(bookingId: string, method: string | null) {
    if (method === 'CASH_ON_PICKUP') return true;
    return (await this.prisma.payment.count({ where: { bookingId, status: 'CAPTURED' } })) > 0;
  }

  private async notifyParties(b: { id: string; reference: string; customerId: string; paymentMethod: string | null; store: { ownerId: string; name: string } }, kind: ActorKind, from: BookingStatus, to: BookingStatus) {
    const data = { bookingId: b.id, status: to };
    const toCustomer = (title: string, body: string) => this.notifications.notify(b.customerId, { type: 'BOOKING_STATUS', title, body, data }, { email: true });
    const toOwner = (title: string, body: string) => this.notifications.notify(b.store.ownerId, { type: 'BOOKING_STATUS', title, body, data });
    const ref = b.reference;
    switch (to) {
      case 'PENDING_APPROVAL': return toOwner('New booking request', `Booking ${ref} is waiting for your approval.`);
      case 'CONFIRMED': return toCustomer('Booking confirmed', `${b.store.name} confirmed booking ${ref}.`);
      case 'REJECTED': return toCustomer('Booking rejected', `${b.store.name} could not accept booking ${ref}.${b.paymentMethod && b.paymentMethod !== 'CASH_ON_PICKUP' ? ' You will be refunded.' : ''}`);
      case 'OUT_FOR_DELIVERY': return toCustomer('Car is on its way', `Your car for booking ${ref} is out for delivery.`);
      case 'ACTIVE': return toCustomer('Rental started', `Booking ${ref} is active. Location sharing is on until the rental ends.`);
      case 'RETURNED': return toCustomer('Car returned', `The car for booking ${ref} was marked as returned.`);
      case 'COMPLETED': return toCustomer('Rental completed', `Booking ${ref} is complete. Please rate your experience.`);
      case 'CANCELLED': return kind === 'CUSTOMER' ? toOwner('Booking cancelled', `The customer cancelled booking ${ref}.`) : toCustomer('Booking cancelled', `Booking ${ref} was cancelled.`);
      case 'DISPUTED': return Promise.all([toCustomer('Dispute opened', `A dispute was opened on booking ${ref}.`), toOwner('Dispute opened', `A dispute was opened on booking ${ref}.`)]);
      default: return from;
    }
  }

  /** Bookings never sent to the store (or never paid, with online payments) release the car after the hold expires. */
  @Cron('*/1 * * * *')
  async expireUnpaid() {
    const stale = await this.prisma.booking.findMany({ where: { status: 'PENDING_PAYMENT', expiresAt: { lt: new Date() } }, select: { id: true }, take: 100 });
    for (const { id } of stale) {
      try {
        await this.transition(id, 'CANCELLED', 'SYSTEM', { note: 'Request was not completed in time' });
      } catch (e) {
        this.log.warn(`expire ${id}: ${(e as Error).message}`);
      }
    }
  }

  // ───────────────────────── disputes & reviews ─────────────────────────

  async openDispute(bookingId: string, actor: Actor, reason: string) {
    await this.actorKind(bookingId, actor);
    if (await this.prisma.dispute.findUnique({ where: { bookingId } })) throw new ConflictException('A dispute is already open');
    const out = await this.transition(bookingId, 'DISPUTED', actor, { note: reason });
    await this.prisma.dispute.create({ data: { bookingId, openedById: actor.id, reason } });
    return out;
  }

  async review(bookingId: string, actor: Actor, rating: number, comment?: string) {
    const kind = await this.actorKind(bookingId, actor);
    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    if (b.status !== 'COMPLETED') throw new BadRequestException('You can review after the rental is completed');
    if (kind !== 'CUSTOMER' && kind !== 'OWNER') throw new ForbiddenException();
    const target = kind === 'CUSTOMER' ? 'STORE' : 'CUSTOMER';
    if (await this.prisma.review.findUnique({ where: { bookingId_target: { bookingId, target } } })) throw new ConflictException('Already reviewed');
    const r = await this.prisma.review.create({
      data: { bookingId, authorId: actor.id, target, rating, comment, ...(target === 'STORE' ? { storeId: b.storeId } : { subjectUserId: b.customerId }) },
    });
    if (target === 'STORE') {
      const agg = await this.prisma.review.aggregate({ where: { storeId: b.storeId, target: 'STORE' }, _avg: { rating: true }, _count: true });
      await this.prisma.store.update({ where: { id: b.storeId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10, ratingCount: agg._count } });
    }
    return r;
  }
}
