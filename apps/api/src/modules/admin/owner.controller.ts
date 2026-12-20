import { Controller, Get, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { feeRules, feeStatus } from '../../common/store-fees';
import { PaymentsService } from '../payments/payments.service';
import { StoresService } from '../stores/stores.service';

/** A booking counts as income once the store approves it. */
const ACCEPTED = ['CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED'] as const;
const n = (d: { toString(): string } | null | undefined) => Number(d?.toString() ?? 0);

/** Owner dashboard: earnings, active rentals, upcoming bookings, utilisation and alerts. */
@Roles('RENTAL_OWNER')
@Controller('owner')
export class OwnerController {
  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService, private readonly payments: PaymentsService, private readonly config: ConfigService) {}

  /** Store statistics for a period: revenue/bookings per day, comparison with the previous period, top cars, status mix, repeat customers. */
  @Get('stats')
  async stats(@CurrentUser() u: AuthUser, @Query('days') daysRaw?: string) {
    const days = Math.min(Math.max(Math.floor(Number(daysRaw)) || 30, 7), 365);
    const storeId = await this.stores.requireStoreId(u.id);
    const DAY = 86_400_000;
    const since = new Date(Date.now() - days * DAY);
    const prevSince = new Date(since.getTime() - days * DAY);
    const [rows, prevAgg, statusGroups, reviews, store] = await Promise.all([
      this.prisma.booking.findMany({
        where: { storeId, createdAt: { gte: since } },
        select: { createdAt: true, status: true, startAt: true, endAt: true, carId: true, customerId: true, car: { select: { brand: true, model: true } }, priceBreakdown: { select: { total: true, storeNet: true } } },
      }),
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { storeId, status: { in: [...ACCEPTED] }, createdAt: { gte: prevSince, lt: since } } }, _sum: { storeNet: true }, _count: true }),
      this.prisma.booking.groupBy({ by: ['status'], where: { storeId }, _count: true }),
      this.prisma.review.aggregate({ where: { storeId, target: 'STORE' }, _avg: { rating: true }, _count: true }),
      this.prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { ratingAvg: true, ratingCount: true } }),
    ]);
    const series = new Map<string, { date: string; revenue: number; bookings: number; requests: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
      series.set(d, { date: d, revenue: 0, bookings: 0, requests: 0 });
    }
    const cars = new Map<string, { carId: string; name: string; bookings: number; revenue: number }>();
    const perCustomer = new Map<string, number>();
    let gross = 0, net = 0, paid = 0, rentalMs = 0, cancelled = 0;
    for (const b of rows) {
      const row = series.get(b.createdAt.toISOString().slice(0, 10));
      if (row) row.requests++;
      if (b.status === 'CANCELLED' || b.status === 'REJECTED') cancelled++;
      if (!(ACCEPTED as readonly string[]).includes(b.status) || !b.priceBreakdown) continue;
      paid++; gross += n(b.priceBreakdown.total); net += n(b.priceBreakdown.storeNet); rentalMs += b.endAt.getTime() - b.startAt.getTime();
      if (row) { row.bookings++; row.revenue += n(b.priceBreakdown.storeNet); }
      const c = cars.get(b.carId) ?? { carId: b.carId, name: `${b.car.brand} ${b.car.model}`, bookings: 0, revenue: 0 };
      c.bookings++; c.revenue += n(b.priceBreakdown.storeNet); cars.set(b.carId, c);
      perCustomer.set(b.customerId, (perCustomer.get(b.customerId) ?? 0) + 1);
    }
    const prevNet = n(prevAgg._sum.storeNet);
    return {
      currency: 'JOD', days,
      totals: {
        net, gross, bookings: paid, requests: rows.length, cancelled,
        cancellationRate: rows.length ? cancelled / rows.length : 0,
        avgBookingValue: paid ? gross / paid : 0, avgRentalDays: paid ? rentalMs / paid / DAY : 0,
        customers: perCustomer.size, repeatCustomers: [...perCustomer.values()].filter((c) => c > 1).length,
      },
      previous: { net: prevNet, bookings: prevAgg._count, netChange: prevNet ? (net - prevNet) / prevNet : null },
      series: [...series.values()],
      topCars: [...cars.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
      statusBreakdown: Object.fromEntries(statusGroups.map((g) => [g.status, g._count])),
      rating: { average: reviews._avg.rating ?? store.ratingAvg, count: reviews._count || store.ratingCount },
    };
  }

  @Get('dashboard')
  async dashboard(@CurrentUser() u: AuthUser) {
    const storeId = await this.stores.requireStoreId(u.id);
    const store = await this.prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    const now = new Date();
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const [earn, month, active, upcoming, pending, cars, exits, lost] = await Promise.all([
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { storeId, status: { in: [...ACCEPTED] } } }, _sum: { total: true, platformFeeAmount: true, taxAmount: true, storeNet: true } }),
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { storeId, status: { in: [...ACCEPTED] }, createdAt: { gte: d30 } } }, _sum: { total: true, storeNet: true } }),
      this.prisma.booking.findMany({ where: { storeId, status: 'ACTIVE' }, select: { id: true, reference: true, endAt: true, geofenceState: true, trackingLost: true, car: { select: { brand: true, model: true } }, customer: { select: { fullName: true } } } }),
      this.prisma.booking.findMany({ where: { storeId, status: { in: ['CONFIRMED', 'OUT_FOR_DELIVERY'] }, startAt: { gte: now } }, orderBy: { startAt: 'asc' }, take: 10, select: { id: true, reference: true, startAt: true, status: true, handoverMethod: true, car: { select: { brand: true, model: true } }, customer: { select: { fullName: true } } } }),
      this.prisma.booking.count({ where: { storeId, status: 'PENDING_APPROVAL' } }),
      this.prisma.car.findMany({ where: { storeId, deletedAt: null }, select: { id: true, brand: true, model: true, status: true } }),
      this.prisma.geofenceEvent.count({ where: { booking: { storeId, status: 'ACTIVE' }, type: 'EXIT', resolvedAt: null } }),
      this.prisma.booking.count({ where: { storeId, status: 'ACTIVE', trackingLost: true } }),
    ]);

    // Utilisation = days booked by rentals that ran in the last 30 days / 30. Booked days, not elapsed time: a car returned early was still paid for.
    const rented = await this.prisma.booking.findMany({ where: { storeId, status: { in: ['ACTIVE', 'RETURNED', 'COMPLETED'] }, endAt: { gte: d30 } }, select: { carId: true, startAt: true, endAt: true } });
    const utilization = cars.map((c) => {
      const ms = rented.filter((b) => b.carId === c.id).reduce((s, b) => s + Math.max(0, b.endAt.getTime() - Math.max(b.startAt.getTime(), d30.getTime())), 0);
      return { carId: c.id, name: `${c.brand} ${c.model}`, status: c.status, days: Math.round(ms / 8_640_000) / 10, rate: Math.min(1, ms / (30 * 86_400_000)) };
    });

    const fees = { ...(await feeStatus(this.prisma, feeRules(this.config), storeId)), cliqAlias: this.config.get<string>('CLIQ_ALIAS') || null };
    const alerts = [
      ...(store.status !== 'APPROVED' ? [{ type: 'STORE_NOT_APPROVED', severity: 'warning', message: `Your store is ${store.status}. It is not visible to customers yet.` }] : []),
      ...(pending ? [{ type: 'PENDING_APPROVALS', severity: 'info', message: `${pending} booking(s) waiting for your approval`, count: pending }] : []),
      ...(exits ? [{ type: 'GEOFENCE_EXIT', severity: 'danger', message: `${exits} rental(s) currently outside the allowed area`, count: exits }] : []),
      ...(lost ? [{ type: 'TRACKING_LOST', severity: 'danger', message: `${lost} rental(s) stopped sharing location`, count: lost }] : []),
      ...(fees.owed > 0 ? [{ type: 'PLATFORM_DEBT', severity: fees.hidden ? 'danger' : 'warning', message: `You owe the platform ${fees.owed.toFixed(3)} in fees.${fees.hidden ? ' Your cars are hidden from customers until you pay.' : fees.payBy ? ` Pay by ${fees.payBy.toISOString().slice(0, 10)} or your cars will be hidden.` : ''}` }] : []),
    ];
    return {
      currency: 'JOD', fees, store: { id: store.id, name: store.name, status: store.status },
      earnings: { gross: n(earn._sum.total), platformFee: n(earn._sum.platformFeeAmount), tax: n(earn._sum.taxAmount), net: n(earn._sum.storeNet), last30Gross: n(month._sum.total), last30Net: n(month._sum.storeNet), payableBalance: (await this.payments.storeBalance(storeId)) / 1000, platformDebt: n(store.platformDebt) },
      activeRentals: active, upcomingBookings: upcoming, pendingApprovals: pending, utilization, alerts,
    };
  }
}
