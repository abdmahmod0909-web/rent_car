import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { Role } from '@prisma/client';
import {
  geofenceTransition, isInsideArea, isTrackingLost, type AreaDefinition, type GeofenceState,
} from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BookingsService } from '../bookings/bookings.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface IncomingPoint { lat: number; lng: number; accuracy?: number; speed?: number; heading?: number; recordedAt: Date }
type Source = 'APP' | 'HARDWARE_TRACKER';

const MAX_FUTURE_MS = 2 * 60_000;

@Injectable()
export class TrackingService {
  private readonly log = new Logger(TrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly bookings: BookingsService,
    private readonly config: ConfigService,
  ) {}

  get intervalSeconds() { return Number(this.config.get('TRACKING_INTERVAL_SECONDS', 120)); }
  get retentionDays() { return Number(this.config.get('LOCATION_RETENTION_DAYS', 90)); }

  config$() {
    return { intervalSeconds: this.intervalSeconds, retentionDays: this.retentionDays };
  }

  /**
   * Ingest a batch of points for an ACTIVE rental. Used by the mobile app and (phase 2) by hardware trackers,
   * so every location source goes through the same geofence logic. Tracking stops by itself: only ACTIVE bookings accept points.
   */
  async ingest(bookingId: string, points: IncomingPoint[], source: Source = 'APP', deviceId?: string) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { store: { select: { ownerId: true, name: true } }, car: { select: { brand: true, model: true } } } });
    if (!b) throw new NotFoundException();
    if (b.status !== 'ACTIVE') throw new ConflictException({ code: 'TRACKING_NOT_ACTIVE', message: 'Tracking is only accepted while the rental is active' });
    const area = b.allowedPolygon as (AreaDefinition & { label?: string }) | null;
    if (!area) throw new BadRequestException('Booking has no allowed area');

    const now = Date.now();
    const valid = points
      .filter((p) => p.recordedAt.getTime() <= now + MAX_FUTURE_MS && (!b.activatedAt || p.recordedAt >= b.activatedAt))
      .sort((a, c) => a.recordedAt.getTime() - c.recordedAt.getTime());
    if (!valid.length) return { accepted: 0, state: b.geofenceState, intervalSeconds: this.intervalSeconds };

    let state = b.geofenceState as GeofenceState | null;
    const events: { type: 'EXIT' | 'REENTRY'; lat: number; lng: number; at: Date }[] = [];
    const rows = valid.map((p) => {
      const inside = isInsideArea({ lat: p.lat, lng: p.lng }, area);
      const t = geofenceTransition(state, inside);
      if (t) events.push({ type: t, lat: p.lat, lng: p.lng, at: p.recordedAt });
      state = inside ? 'INSIDE' : 'OUTSIDE';
      return { bookingId, lat: p.lat, lng: p.lng, accuracy: p.accuracy, speed: p.speed, heading: p.heading, source, deviceId, insideArea: inside, recordedAt: p.recordedAt };
    });

    await this.prisma.locationPoint.createMany({ data: rows });
    const last = valid[valid.length - 1]!;
    const wasLost = b.trackingLost;
    await this.prisma.booking.update({
      where: { id: bookingId },
      data: { geofenceState: state, trackingLost: false, lastPointAt: !b.lastPointAt || last.recordedAt > b.lastPointAt ? last.recordedAt : b.lastPointAt },
    });

    if (wasLost) {
      await this.prisma.geofenceEvent.updateMany({ where: { bookingId, type: 'TRACKING_LOST', resolvedAt: null }, data: { resolvedAt: new Date() } });
      await this.prisma.geofenceEvent.create({ data: { bookingId, type: 'TRACKING_RESUMED', lat: last.lat, lng: last.lng, occurredAt: last.recordedAt } });
    }
    for (const e of events) {
      if (e.type === 'REENTRY') await this.prisma.geofenceEvent.updateMany({ where: { bookingId, type: 'EXIT', resolvedAt: null }, data: { resolvedAt: e.at } });
      await this.prisma.geofenceEvent.create({ data: { bookingId, type: e.type, lat: e.lat, lng: e.lng, occurredAt: e.at } });
      await this.notifyGeofence(b, e, area.label ?? 'the allowed area');
    }
    return { accepted: rows.length, state, intervalSeconds: this.intervalSeconds };
  }

  private async notifyGeofence(
    b: { id: string; reference: string; customerId: string; store: { ownerId: string }; car: { brand: string; model: string } },
    e: { type: 'EXIT' | 'REENTRY'; lat: number; lng: number; at: Date }, areaLabel: string,
  ) {
    const car = `${b.car.brand} ${b.car.model}`;
    const data = { bookingId: b.id, lat: e.lat, lng: e.lng, at: e.at.toISOString() };
    if (e.type === 'EXIT') {
      // the store gets the loud version: push + in-app + email + SMS, with the position
      await Promise.all([
        this.notifications.notify(b.store.ownerId, { type: 'GEOFENCE_EXIT', title: 'Car left the allowed area', body: `${car} (booking ${b.reference}) left ${areaLabel} at ${e.at.toISOString().slice(11, 16)} UTC. Position ${e.lat.toFixed(5)}, ${e.lng.toFixed(5)}.`, data }, { email: true, sms: true }),
        this.notifications.notify(b.customerId, { type: 'GEOFENCE_EXIT_CUSTOMER', title: 'You left the allowed area', body: `Your rental ${b.reference} is limited to ${areaLabel}. Please return to the allowed area.`, data }, { sms: true }),
      ]);
    } else {
      await Promise.all([
        this.notifications.notify(b.store.ownerId, { type: 'GEOFENCE_REENTRY', title: 'Car is back in the allowed area', body: `${car} (booking ${b.reference}) re-entered ${areaLabel}.`, data }),
        this.notifications.notify(b.customerId, { type: 'GEOFENCE_REENTRY_CUSTOMER', title: 'Back in the allowed area', body: `Thanks – you are inside ${areaLabel} again.`, data }, { push: true }),
      ]);
    }
  }

  // ───────────────────────── reads ─────────────────────────

  async forBooking(bookingId: string, user: { id: string; role: Role }, sinceIso?: string) {
    await this.bookings.actorKind(bookingId, user);
    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { status: true, allowedPolygon: true, geofenceState: true, lastPointAt: true, trackingLost: true, activatedAt: true } });
    const since = sinceIso ? new Date(sinceIso) : undefined;
    const [points, events] = await Promise.all([
      this.prisma.locationPoint.findMany({ where: { bookingId, ...(since && { recordedAt: { gt: since } }) }, orderBy: { recordedAt: 'desc' }, take: 1000, select: { lat: true, lng: true, speed: true, insideArea: true, recordedAt: true, source: true } }),
      this.prisma.geofenceEvent.findMany({ where: { bookingId }, orderBy: { occurredAt: 'asc' } }),
    ]);
    return {
      tracking: b.status === 'ACTIVE', state: b.geofenceState, trackingLost: b.trackingLost, lastPointAt: b.lastPointAt, area: b.allowedPolygon,
      lastPoint: points[0] ?? null, trail: points.reverse(), events, intervalSeconds: this.intervalSeconds,
    };
  }

  /** Owner: every active rental with its last known position. */
  async live(ownerId: string) {
    const bookings = await this.prisma.booking.findMany({
      where: { status: 'ACTIVE', store: { ownerId } },
      select: { id: true, reference: true, geofenceState: true, lastPointAt: true, trackingLost: true, endAt: true, allowedPolygon: true, car: { select: { brand: true, model: true, plateNumber: true } }, customer: { select: { fullName: true, phone: true } } },
    });
    return Promise.all(bookings.map(async (b) => {
      const last = await this.prisma.locationPoint.findFirst({ where: { bookingId: b.id }, orderBy: { recordedAt: 'desc' }, select: { lat: true, lng: true, recordedAt: true, insideArea: true } });
      const { allowedPolygon, ...rest } = b;
      return { ...rest, area: (allowedPolygon as { label?: string } | null)?.label ?? null, lastPoint: last };
    }));
  }

  // ───────────────────────── hardware trackers (phase 2) ─────────────────────────

  async ingestFromDevice(apiKey: string | undefined, carId: string, deviceId: string, points: IncomingPoint[]) {
    const expected = this.config.get<string>('TRACKER_API_KEY');
    if (!expected) throw new ForbiddenException('Hardware tracker ingest is disabled');
    if (apiKey !== expected) throw new ForbiddenException('Invalid tracker key');
    const b = await this.prisma.booking.findFirst({ where: { carId, status: 'ACTIVE' }, select: { id: true } });
    if (!b) throw new NotFoundException('No active rental for this car');
    return this.ingest(b.id, points, 'HARDWARE_TRACKER', deviceId);
  }

  // ───────────────────────── background jobs ─────────────────────────

  /** Alert when an active rental stops reporting (location turned off, phone dead, app killed). */
  @Cron('*/1 * * * *')
  async detectLostTracking() {
    const now = new Date();
    const active = await this.prisma.booking.findMany({
      where: { status: 'ACTIVE', trackingLost: false },
      select: { id: true, reference: true, customerId: true, lastPointAt: true, activatedAt: true, store: { select: { ownerId: true } }, car: { select: { brand: true, model: true } } },
    });
    for (const b of active) {
      if (!isTrackingLost(b.lastPointAt ?? b.activatedAt, now, this.intervalSeconds)) continue;
      const claimed = await this.prisma.booking.updateMany({ where: { id: b.id, trackingLost: false }, data: { trackingLost: true } });
      if (!claimed.count) continue;
      await this.prisma.geofenceEvent.create({ data: { bookingId: b.id, type: 'TRACKING_LOST' } });
      const last = b.lastPointAt?.toISOString().slice(11, 16);
      await Promise.all([
        this.notifications.notify(b.store.ownerId, { type: 'TRACKING_LOST', title: 'Location sharing stopped', body: `${b.car.brand} ${b.car.model} (booking ${b.reference}) has not reported its position${last ? ` since ${last} UTC` : ' since the rental started'}.`, data: { bookingId: b.id } }, { email: true, sms: true }),
        this.notifications.notify(b.customerId, { type: 'TRACKING_LOST_CUSTOMER', title: 'Please turn location sharing on', body: `Location sharing is required while booking ${b.reference} is active. Open the Rentee app and allow location "Always".`, data: { bookingId: b.id } }, { sms: true }),
      ]);
    }
  }

  /** Privacy: delete old positions, except for bookings that are under dispute. */
  @Cron('0 3 * * *')
  async purgeOldLocations() {
    const cutoff = new Date(Date.now() - this.retentionDays * 86_400_000);
    const r = await this.prisma.locationPoint.deleteMany({ where: { recordedAt: { lt: cutoff }, booking: { dispute: null, status: { not: 'DISPUTED' } } } });
    if (r.count) this.log.log(`Purged ${r.count} location points older than ${this.retentionDays} days`);
    return r.count;
  }
}
