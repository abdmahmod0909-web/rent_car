import { Controller, Get } from '@nestjs/common';
import { toFils } from '@rentgo/shared';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';
import { StoresService } from '../stores/stores.service';

const PAID = ['PENDING_APPROVAL', 'CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED'] as const;
const n = (d: { toString(): string } | null | undefined) => Number(d?.toString() ?? 0);

/** Owner dashboard: earnings, active rentals, upcoming bookings, utilisation and alerts. */
@Roles('RENTAL_OWNER')
@Controller('owner')
export class OwnerController {
  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService, private readonly payments: PaymentsService) {}

  @Get('dashboard')
  async dashboard(@CurrentUser() u: AuthUser) {
    const storeId = await this.stores.requireStoreId(u.id);
    const store = await this.prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    const now = new Date();
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const [earn, month, active, upcoming, pending, cars, exits, lost] = await Promise.all([
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { storeId, status: { in: [...PAID] } } }, _sum: { total: true, platformFeeAmount: true, taxAmount: true, storeNet: true } }),
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { storeId, status: { in: [...PAID] }, createdAt: { gte: d30 } } }, _sum: { total: true, storeNet: true } }),
      this.prisma.booking.findMany({ where: { storeId, status: 'ACTIVE' }, select: { id: true, reference: true, endAt: true, geofenceState: true, trackingLost: true, car: { select: { brand: true, model: true } }, customer: { select: { fullName: true } } } }),
      this.prisma.booking.findMany({ where: { storeId, status: { in: ['CONFIRMED', 'OUT_FOR_DELIVERY'] }, startAt: { gte: now } }, orderBy: { startAt: 'asc' }, take: 10, select: { id: true, reference: true, startAt: true, status: true, handoverMethod: true, car: { select: { brand: true, model: true } }, customer: { select: { fullName: true } } } }),
      this.prisma.booking.count({ where: { storeId, status: 'PENDING_APPROVAL' } }),
      this.prisma.car.findMany({ where: { storeId, deletedAt: null }, select: { id: true, brand: true, model: true, status: true } }),
      this.prisma.geofenceEvent.count({ where: { booking: { storeId, status: 'ACTIVE' }, type: 'EXIT', resolvedAt: null } }),
      this.prisma.booking.count({ where: { storeId, status: 'ACTIVE', trackingLost: true } }),
    ]);

    // Utilisation = rented days in the last 30 days / 30
    const rented = await this.prisma.booking.findMany({ where: { storeId, status: { in: ['ACTIVE', 'RETURNED', 'COMPLETED'] }, endAt: { gte: d30 }, startAt: { lte: now } }, select: { carId: true, startAt: true, endAt: true } });
    const utilization = cars.map((c) => {
      const ms = rented.filter((b) => b.carId === c.id).reduce((s, b) => s + Math.max(0, Math.min(b.endAt.getTime(), now.getTime()) - Math.max(b.startAt.getTime(), d30.getTime())), 0);
      return { carId: c.id, name: `${c.brand} ${c.model}`, status: c.status, rate: Math.min(1, ms / (30 * 86_400_000)) };
    });

    const alerts = [
      ...(store.status !== 'APPROVED' ? [{ type: 'STORE_NOT_APPROVED', severity: 'warning', message: `Your store is ${store.status}. It is not visible to customers yet.` }] : []),
      ...(pending ? [{ type: 'PENDING_APPROVALS', severity: 'info', message: `${pending} booking(s) waiting for your approval`, count: pending }] : []),
      ...(exits ? [{ type: 'GEOFENCE_EXIT', severity: 'danger', message: `${exits} rental(s) currently outside the allowed area`, count: exits }] : []),
      ...(lost ? [{ type: 'TRACKING_LOST', severity: 'danger', message: `${lost} rental(s) stopped sharing location`, count: lost }] : []),
      ...(n(store.platformDebt) > 0 ? [{ type: 'PLATFORM_DEBT', severity: 'warning', message: `You owe the platform ${n(store.platformDebt).toFixed(3)} in fees on cash orders (deducted from your next payout).` }] : []),
    ];
    return {
      currency: 'JOD', store: { id: store.id, name: store.name, status: store.status },
      earnings: { gross: n(earn._sum.total), platformFee: n(earn._sum.platformFeeAmount), tax: n(earn._sum.taxAmount), net: n(earn._sum.storeNet), last30Gross: n(month._sum.total), last30Net: n(month._sum.storeNet), payableBalance: (await this.payments.storeBalance(storeId)) / 1000, platformDebt: n(store.platformDebt) },
      activeRentals: active, upcomingBookings: upcoming, pendingApprovals: pending, utilization, alerts,
    };
  }
}
void toFils;
