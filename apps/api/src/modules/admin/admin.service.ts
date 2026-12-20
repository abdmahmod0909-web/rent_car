import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LedgerType, Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import { BLOCKING_BOOKING_STATUSES, toFils } from '@rentgo/shared';
import { FieldCryptoService } from '../../common/crypto/field-crypto.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { AuthService } from '../auth/auth.service';
import { BookingsService } from '../bookings/bookings.service';
import { LEGAL_NOTICE, TEMPLATE_PLACEHOLDERS } from '../contracts/default-templates';
import { feeRules, hiddenStoreIds, onlinePayments } from '../../common/store-fees';
import { PaymentsService } from '../payments/payments.service';

/** A booking counts once the store approves it. */
const PAID_STATUSES = ['CONFIRMED', 'OUT_FOR_DELIVERY', 'ACTIVE', 'RETURNED', 'COMPLETED', 'DISPUTED'] as const;
const page = (q: { page?: number; pageSize?: number }) => ({ skip: ((q.page ?? 1) - 1) * (q.pageSize ?? 25), take: q.pageSize ?? 25 });
const DELETED_NAME = 'Deleted user';
const num = (d?: Prisma.Decimal | null) => Number(d?.toString() ?? 0);

@Injectable()
export class AdminService {
  private readonly log = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly payments: PaymentsService,
    private readonly bookings: BookingsService, private readonly crypto: FieldCryptoService, private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  audit(actorId: string, action: string, entity: string, entityId: string | null, meta: object = {}, ip?: string) {
    return this.prisma.auditLog.create({ data: { actorId, action, entity, entityId, meta: meta as never, ip } });
  }

  // ───────────────────────── dashboard ─────────────────────────

  async overview(days = 30) {
    const since = new Date(Date.now() - days * 86_400_000);
    const [users, stores, cars, active, paidAgg, bookingsInRange] = await Promise.all([
      this.prisma.user.groupBy({ by: ['role'], _count: true }),
      this.prisma.store.groupBy({ by: ['status'], _count: true }),
      this.prisma.car.count({ where: { deletedAt: null } }),
      this.prisma.booking.count({ where: { status: 'ACTIVE' } }),
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { status: { in: [...PAID_STATUSES] } } }, _sum: { total: true, platformFeeAmount: true, taxAmount: true }, _count: true }),
      this.prisma.booking.findMany({ where: { createdAt: { gte: since }, status: { in: [...PAID_STATUSES] } }, select: { createdAt: true, priceBreakdown: { select: { total: true, platformFeeAmount: true } } } }),
    ]);
    const series = new Map<string, { date: string; gmv: number; revenue: number; bookings: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      series.set(d, { date: d, gmv: 0, revenue: 0, bookings: 0 });
    }
    for (const b of bookingsInRange) {
      const row = series.get(b.createdAt.toISOString().slice(0, 10));
      if (row && b.priceBreakdown) { row.gmv += num(b.priceBreakdown.total); row.revenue += num(b.priceBreakdown.platformFeeAmount); row.bookings++; }
    }
    return {
      currency: this.config.get('DEFAULT_CURRENCY'),
      users: { total: users.reduce((s, u) => s + u._count, 0), byRole: Object.fromEntries(users.map((u) => [u.role, u._count])) },
      stores: { total: stores.reduce((s, x) => s + x._count, 0), byStatus: Object.fromEntries(stores.map((x) => [x.status, x._count])) },
      cars, activeRentals: active, paidBookings: paidAgg._count,
      gmv: num(paidAgg._sum.total), platformRevenue: num(paidAgg._sum.platformFeeAmount), taxCollected: num(paidAgg._sum.taxAmount),
      pendingStores: stores.find((s) => s.status === 'PENDING_APPROVAL')?._count ?? 0,
      series: [...series.values()],
    };
  }

  // ───────────────────────── stores ─────────────────────────

  async stores(q: { status?: string; q?: string; page?: number; pageSize?: number }) {
    const where: Prisma.StoreWhereInput = { ...(q.status && { status: q.status as never }), ...(q.q && { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { commercialRegNumber: { contains: q.q, mode: 'insensitive' } }] }) };
    const [total, items] = await Promise.all([
      this.prisma.store.count({ where }),
      this.prisma.store.findMany({ where, ...page(q), orderBy: { createdAt: 'desc' }, include: { owner: { select: { id: true, fullName: true, email: true, phone: true } }, _count: { select: { cars: true, bookings: true } } } }),
    ]);
    const hidden = await hiddenStoreIds(this.prisma, feeRules(this.config));
    return { total, items: items.map((s) => ({ ...s, hiddenForFees: hidden.includes(s.id) })) };
  }

  async store(id: string) {
    const s = await this.prisma.store.findUnique({ where: { id }, include: { owner: { select: { id: true, fullName: true, email: true, phone: true } }, documents: true, delivery: true, _count: { select: { cars: true, bookings: true } } } });
    if (!s) throw new NotFoundException();
    return {
      ...s, logoUrl: s.logoKey ? await this.storage.signedUrl(s.logoKey) : null,
      documents: await Promise.all(s.documents.map(async (d) => ({ id: d.id, type: d.type, url: await this.storage.signedUrl(d.fileKey, 300) }))),
      balance: (await this.payments.storeBalance(id)) / 1000,
    };
  }

  async setStoreStatus(adminId: string, id: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED', reason: string | undefined, ip?: string) {
    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw new NotFoundException();
    const updated = await this.prisma.store.update({ where: { id }, data: { status, rejectionReason: status === 'APPROVED' ? null : reason ?? null } });
    await this.audit(adminId, `STORE_${status}`, 'Store', id, { from: store.status, reason: reason ?? null }, ip);
    return updated;
  }

  // ───────────────────────── users ─────────────────────────

  async users(q: { role?: string; status?: string; q?: string; page?: number; pageSize?: number }) {
    const where: Prisma.UserWhereInput = { NOT: { fullName: DELETED_NAME, email: null, phone: null, passwordHash: null }, ...(q.role && { role: q.role as never }), ...(q.status && { status: q.status as never }), ...(q.q && { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q, mode: 'insensitive' } }] }) };
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({ where, ...page(q), orderBy: { createdAt: 'desc' }, select: { id: true, fullName: true, email: true, phone: true, role: true, status: true, phoneVerified: true, emailVerified: true, createdAt: true, customerProfile: { select: { verified: true } }, _count: { select: { bookings: true } } } }),
    ]);
    return { total, items: items.map(({ customerProfile: p, ...u }) => ({ ...u, identity: p ? (p.verified ? 'VERIFIED' : 'SUBMITTED') : 'MISSING' })) };
  }

  async user(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, include: { customerProfile: true, bookings: { take: 20, orderBy: { createdAt: 'desc' }, select: { id: true, reference: true, status: true, startAt: true, endAt: true } }, stores: { select: { id: true, name: true, status: true } } } });
    if (!u) throw new NotFoundException();
    const { passwordHash: _p, customerProfile: p, ...rest } = u;
    return {
      ...rest,
      profile: p && {
        nationalId: p.nationalIdEnc ? this.crypto.decrypt(p.nationalIdEnc) : null, licenseNumber: p.licenseNumberEnc ? this.crypto.decrypt(p.licenseNumberEnc) : null,
        licenseExpiry: p.licenseExpiry, verified: p.verified,
        idDocumentUrl: p.idDocumentKey ? await this.storage.signedUrl(p.idDocumentKey, 300) : null,
        licenseDocumentUrl: p.licenseDocumentKey ? await this.storage.signedUrl(p.licenseDocumentKey, 300) : null,
      },
    };
  }

  async setUserStatus(adminId: string, id: string, status: 'ACTIVE' | 'BLOCKED', reason: string | undefined, ip?: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, select: { role: true, status: true } });
    if (!u) throw new NotFoundException();
    if (u.role === 'PLATFORM_ADMIN') throw new BadRequestException('Admins cannot be blocked here');
    await this.prisma.user.update({ where: { id }, data: { status } });
    if (status === 'BLOCKED') await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit(adminId, `USER_${status}`, 'User', id, { from: u.status, reason }, ip);
    return { ok: true };
  }

  /** Returns a random password, shown to the admin once. Admins change their own in Settings. */
  async resetUserPassword(adminId: string, id: string, ip?: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, select: { role: true } });
    if (!u) throw new NotFoundException();
    if (u.role === 'PLATFORM_ADMIN') throw new BadRequestException('Admins change their own password in Settings');
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const password = Array.from({ length: 12 }, () => A[randomInt(A.length)]).join('');
    await this.auth.setPassword(id, password);
    await this.audit(adminId, 'USER_PASSWORD_RESET', 'User', id, {}, ip);
    return { password };
  }

  /**
   * Without history the account, its store and its files are removed. With past bookings or chats the other side and the
   * signed contracts still need the records, so only the personal data, documents and access are removed.
   */
  async deleteUser(adminId: string, id: string, ip?: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, include: { customerProfile: true, stores: { include: { documents: true, cars: { include: { images: true } } } } } });
    if (!u) throw new NotFoundException();
    if (u.role === 'PLATFORM_ADMIN') throw new BadRequestException('Admins cannot be deleted');
    const inStores = { storeId: { in: u.stores.map((s) => s.id) } };
    const bookings: Prisma.BookingWhereInput = { OR: [{ customerId: id }, inStores] };
    if (await this.prisma.booking.count({ where: { AND: [bookings, { status: { in: BLOCKING_BOOKING_STATUSES } }] } })) throw new ConflictException('This user has bookings in progress. Finish or cancel them first.');
    if (u.stores.some((s) => s.platformDebt.gt(0))) throw new ConflictException('This store still owes fees. Record the payment first, or block the user instead.');
    const recordsKept = (await Promise.all([
      this.prisma.booking.count({ where: bookings }), this.prisma.conversation.count({ where: { OR: [{ customerId: id }, inStores] } }),
      this.prisma.message.count({ where: { senderId: id } }), this.prisma.review.count({ where: { authorId: id } }), this.prisma.payout.count({ where: inStores }),
    ])).some((n) => n > 0);

    const files = [u.avatarKey, u.customerProfile?.idDocumentKey, u.customerProfile?.licenseDocumentKey, ...u.stores.flatMap((s) => s.documents.map((d) => d.fileKey))];
    if (!recordsKept) files.push(...u.stores.flatMap((s) => [s.logoKey, s.contractPdfKey, ...s.cars.flatMap((c) => c.images.map((i) => i.fileKey))]));
    const own = { where: { userId: id } };
    const steps: Prisma.PrismaPromise<unknown>[] = recordsKept
      ? [
          this.prisma.user.update({ where: { id }, data: { fullName: DELETED_NAME, email: null, phone: null, passwordHash: null, avatarKey: null, status: 'BLOCKED', emailVerified: false, phoneVerified: false } }),
          this.prisma.customerProfile.deleteMany(own), this.prisma.refreshToken.deleteMany(own), this.prisma.otpCode.deleteMany(own), this.prisma.deviceToken.deleteMany(own), this.prisma.notification.deleteMany(own),
          this.prisma.storeDocument.deleteMany({ where: inStores }),
          this.prisma.car.updateMany({ where: { ...inStores, deletedAt: null }, data: { deletedAt: new Date(), status: 'MAINTENANCE' } }),
          this.prisma.store.updateMany({ where: { ownerId: id }, data: { status: 'SUSPENDED', rejectionReason: 'Owner account deleted' } }),
        ]
      : [this.prisma.store.deleteMany({ where: { ownerId: id } }), this.prisma.user.delete({ where: { id } })];
    try {
      await this.prisma.$transaction(steps);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') throw new ConflictException('This user just started a booking or chat. Try again.');
      throw e;
    }
    for (const r of await Promise.allSettled(files.filter((k): k is string => !!k).map((k) => this.storage.delete(k)))) {
      if (r.status === 'rejected') this.log.error(`File of deleted user ${id} was not removed: ${r.reason}`);
    }
    await this.audit(adminId, 'USER_DELETED', 'User', id, { role: u.role, recordsKept }, ip);
    return { deleted: true, recordsKept };
  }

  async verifyCustomer(adminId: string, id: string, ip?: string) {
    const p = await this.prisma.customerProfile.findUnique({ where: { userId: id } });
    if (!p) throw new BadRequestException('This customer has not added their ID and driving licence yet');
    await this.prisma.customerProfile.update({ where: { userId: id }, data: { verified: true, verifiedAt: new Date() } });
    await this.prisma.user.update({ where: { id }, data: { status: 'ACTIVE' } });
    await this.audit(adminId, 'CUSTOMER_VERIFIED', 'User', id, {}, ip);
    return { ok: true };
  }

  // ───────────────────────── orders & finance ─────────────────────────

  async orders(q: { status?: string; storeId?: string; from?: Date; to?: Date; q?: string; page?: number; pageSize?: number }) {
    const where: Prisma.BookingWhereInput = {
      ...(q.status && { status: q.status as never }), ...(q.storeId && { storeId: q.storeId }),
      ...((q.from || q.to) && { createdAt: { ...(q.from && { gte: q.from }), ...(q.to && { lte: q.to }) } }),
      ...(q.q && { OR: [{ reference: { contains: q.q, mode: 'insensitive' } }, { customer: { fullName: { contains: q.q, mode: 'insensitive' } } }] }),
    };
    const [total, items] = await Promise.all([
      this.prisma.booking.count({ where }),
      this.prisma.booking.findMany({ where, ...page(q), orderBy: { createdAt: 'desc' }, include: { store: { select: { id: true, name: true } }, customer: { select: { id: true, fullName: true } }, car: { select: { brand: true, model: true } }, priceBreakdown: { select: { total: true, platformFeeAmount: true, currency: true } } } }),
    ]);
    return { total, items };
  }

  async payments_(q: { status?: string; method?: string; page?: number; pageSize?: number }) {
    const where: Prisma.PaymentWhereInput = { ...(q.status && { status: q.status as never }), ...(q.method && { method: q.method as never }) };
    const [total, items] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({ where, ...page(q), orderBy: { createdAt: 'desc' }, include: { booking: { select: { reference: true, store: { select: { name: true } } } } } }),
    ]);
    return { total, items: items.map(({ rawResponse: _r, ...p }) => p) };
  }

  async ledger(q: { type?: string; storeId?: string; bookingId?: string; page?: number; pageSize?: number }) {
    const where: Prisma.LedgerEntryWhereInput = { ...(q.type && { type: q.type as LedgerType }), ...(q.storeId && { storeId: q.storeId }), ...(q.bookingId && { bookingId: q.bookingId }) };
    const [total, items] = await Promise.all([
      this.prisma.ledgerEntry.count({ where }),
      this.prisma.ledgerEntry.findMany({ where, ...page(q), orderBy: { createdAt: 'desc' }, include: { booking: { select: { reference: true } } } }),
    ]);
    return { total, items };
  }

  async finance() {
    const sum = async (type: LedgerType) => num((await this.prisma.ledgerEntry.aggregate({ where: { type }, _sum: { amount: true } }))._sum.amount);
    const [fees, refunds, payouts, hold, release, capture, cashDebt, stores] = await Promise.all([
      this.prisma.bookingPriceBreakdown.aggregate({ where: { booking: { status: { in: [...PAID_STATUSES] }, paymentMethod: { not: 'CASH_ON_PICKUP' } } }, _sum: { platformFeeAmount: true } }),
      sum('REFUND'), sum('PAYOUT'), sum('DEPOSIT_HOLD'), sum('DEPOSIT_RELEASE'), sum('DEPOSIT_CAPTURE'), sum('STORE_FEE_DEBT'),
      this.prisma.store.findMany({ where: { status: 'APPROVED' }, select: { id: true, name: true, platformDebt: true } }),
    ]);
    const balances = await Promise.all(stores.map(async (s) => ({ storeId: s.id, name: s.name, payable: (await this.payments.storeBalance(s.id)) / 1000, platformDebt: num(s.platformDebt) })));
    return {
      feesOnOnlinePayments: num(fees._sum.platformFeeAmount), refundsTotal: Math.abs(refunds), payoutsTotal: Math.abs(payouts), cashFeesOwedByStores: Math.abs(cashDebt),
      depositLiability: hold + release - capture, storeBalances: balances.filter((b) => b.payable !== 0 || b.platformDebt > 0),
    };
  }

  payouts(q: { status?: string; page?: number; pageSize?: number }) {
    return this.prisma.payout.findMany({ where: q.status ? { status: q.status as never } : {}, ...page(q), orderBy: { createdAt: 'desc' }, include: { store: { select: { name: true } } } });
  }
  refunds(q: { page?: number; pageSize?: number }) {
    return this.prisma.refund.findMany({ ...page(q), orderBy: { createdAt: 'desc' }, include: { booking: { select: { reference: true } } } });
  }

  // ───────────────────────── disputes ─────────────────────────

  disputes(q: { status?: string; page?: number; pageSize?: number }) {
    return this.prisma.dispute.findMany({
      where: q.status ? { status: q.status as never } : {}, ...page(q), orderBy: { createdAt: 'desc' },
      include: { booking: { select: { id: true, reference: true, status: true, store: { select: { name: true } }, customer: { select: { fullName: true } } } } },
    });
  }

  /** Everything an admin needs to rule on a dispute, in one call. */
  async dispute(id: string) {
    const d = await this.prisma.dispute.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    const bookingId = d.bookingId;
    const [booking, conv, photos, events, signatures, contract] = await Promise.all([
      this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { priceBreakdown: true, store: { select: { name: true, ownerId: true } }, customer: { select: { id: true, fullName: true } }, car: true, payments: true } }),
      this.prisma.conversation.findFirst({ where: { OR: [{ bookingId }, { bookingId: null, customerId: (await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).customerId }] }, include: { messages: { orderBy: { createdAt: 'asc' }, take: 200 } } }),
      this.prisma.conditionPhoto.findMany({ where: { bookingId }, orderBy: [{ phase: 'asc' }, { capturedAt: 'asc' }] }),
      this.prisma.geofenceEvent.findMany({ where: { bookingId }, orderBy: { occurredAt: 'asc' } }),
      this.prisma.contractSignature.findMany({ where: { contract: { bookingId } }, select: { signerRole: true, typedName: true, signedAt: true, ip: true, contentHash: true } }),
      this.prisma.contract.findUnique({ where: { bookingId }, select: { id: true, contentHash: true, pdfKey: true } }),
    ]);
    return {
      dispute: d, booking,
      chat: conv?.messages.map((m) => ({ id: m.id, senderId: m.senderId, type: m.type, body: m.body, createdAt: m.createdAt })) ?? [],
      photos: await Promise.all(photos.map(async (p) => ({ id: p.id, phase: p.phase, takenBy: p.takenBy, angle: p.angle, sha256: p.sha256, capturedAt: p.capturedAt, lat: p.lat, lng: p.lng, url: await this.storage.signedUrl(p.fileKey, 900) }))),
      geofenceEvents: events, signatures, contractPdfUrl: contract?.pdfKey ? await this.storage.signedUrl(contract.pdfKey, 900) : null,
    };
  }

  async resolveDispute(adminId: string, id: string, body: { resolution: string; outcome: 'COMPLETED' | 'CANCELLED'; depositDeduction?: number; refundAmount?: number }, ip?: string) {
    const d = await this.prisma.dispute.findUnique({ where: { id } });
    if (!d) throw new NotFoundException();
    if (d.status === 'RESOLVED') throw new ConflictException('Already resolved');
    const admin = { id: adminId, role: 'PLATFORM_ADMIN' as const };
    await this.bookings.transition(d.bookingId, body.outcome, admin, {
      note: `Dispute resolved: ${body.resolution}`.slice(0, 500), depositDeduction: body.depositDeduction,
      refundOverrideFils: body.refundAmount != null ? Math.round(body.refundAmount * 1000) : undefined,
    });
    const r = await this.prisma.dispute.update({ where: { id }, data: { status: 'RESOLVED', resolution: body.resolution, resolvedById: adminId, resolvedAt: new Date() } });
    await this.audit(adminId, 'DISPUTE_RESOLVED', 'Dispute', id, body, ip);
    return r;
  }

  // ───────────────────────── contract templates ─────────────────────────

  async templates(language?: string) {
    return {
      notice: LEGAL_NOTICE, placeholders: TEMPLATE_PLACEHOLDERS,
      items: await this.prisma.contractTemplate.findMany({ where: language ? { language } : {}, orderBy: [{ language: 'asc' }, { version: 'desc' }] }),
    };
  }

  /** Templates are immutable once created: edits create a new version, so signed contracts always point at their exact text. */
  async createTemplate(adminId: string, language: string, bodyHtml: string, governingLaw: string | undefined, ip?: string) {
    const last = await this.prisma.contractTemplate.findFirst({ where: { language }, orderBy: { version: 'desc' } });
    const t = await this.prisma.contractTemplate.create({ data: { language, version: (last?.version ?? 0) + 1, bodyHtml, governingLaw: governingLaw ?? this.config.get('GOVERNING_LAW', 'Jordan'), active: false, createdById: adminId } });
    await this.audit(adminId, 'CONTRACT_TEMPLATE_CREATED', 'ContractTemplate', t.id, { language, version: t.version }, ip);
    return { ...t, notice: LEGAL_NOTICE };
  }

  async activateTemplate(adminId: string, id: string, ip?: string) {
    const t = await this.prisma.contractTemplate.findUnique({ where: { id } });
    if (!t) throw new NotFoundException();
    await this.prisma.$transaction([
      this.prisma.contractTemplate.updateMany({ where: { language: t.language, active: true }, data: { active: false } }),
      this.prisma.contractTemplate.update({ where: { id }, data: { active: true } }),
    ]);
    await this.audit(adminId, 'CONTRACT_TEMPLATE_ACTIVATED', 'ContractTemplate', id, { language: t.language, version: t.version }, ip);
    return { ok: true, notice: LEGAL_NOTICE };
  }

  // ───────────────────────── settings, areas, audit, reports ─────────────────────────

  settings() {
    const c = this.config;
    return {
      platformFeePercent: Number(c.get('PLATFORM_FEE_PERCENT')), platformFeeBase: c.get('PLATFORM_FEE_BASE'), platformAccountId: c.get('PLATFORM_ACCOUNT_ID') || null,
      currency: c.get('DEFAULT_CURRENCY'), country: c.get('DEFAULT_COUNTRY'), governingLaw: c.get('GOVERNING_LAW'),
      paymentProvider: onlinePayments(c) ? c.get('PAYMENT_PROVIDER') : null,
      paymentMethods: onlinePayments(c) ? [c.get('PAYMENT_PROVIDER') === 'mock' ? 'MOCK (dev only)' : 'CARD', 'APPLE_PAY', 'GOOGLE_PAY', 'CLIQ', 'CASH_ON_PICKUP (per store)'] : ['Directly to the store'],
      cliqAlias: c.get('CLIQ_ALIAS') || null, storeFeeLimit: Number(c.get('STORE_FEE_LIMIT')), storeFeeGraceDays: Number(c.get('STORE_FEE_GRACE_DAYS')), trackingIntervalSeconds: Number(c.get('TRACKING_INTERVAL_SECONDS')), locationRetentionDays: Number(c.get('LOCATION_RETENTION_DAYS')),
      note: 'These values come from environment variables and are read-only here.', legalNotice: LEGAL_NOTICE,
    };
  }

  areas() {
    return this.prisma.allowedArea.findMany({ orderBy: { nameEn: 'asc' } });
  }
  async saveArea(adminId: string, id: string | null, data: Prisma.AllowedAreaUncheckedCreateInput, ip?: string) {
    const a = id ? await this.prisma.allowedArea.update({ where: { id }, data }) : await this.prisma.allowedArea.create({ data });
    await this.audit(adminId, id ? 'AREA_UPDATED' : 'AREA_CREATED', 'AllowedArea', a.id, { nameEn: a.nameEn }, ip);
    return a;
  }
  async deleteArea(adminId: string, id: string, ip?: string) {
    if (await this.prisma.booking.count({ where: { allowedAreaId: id } })) {
      await this.prisma.allowedArea.update({ where: { id }, data: { active: false } }); // keep history: deactivate instead
      await this.audit(adminId, 'AREA_DEACTIVATED', 'AllowedArea', id, {}, ip);
      return { ok: true, deactivated: true };
    }
    await this.prisma.allowedArea.delete({ where: { id } });
    await this.audit(adminId, 'AREA_DELETED', 'AllowedArea', id, {}, ip);
    return { ok: true };
  }

  async auditLog(q: { entity?: string; actorId?: string; page?: number; pageSize?: number }) {
    const where: Prisma.AuditLogWhereInput = { ...(q.entity && { entity: q.entity }), ...(q.actorId && { actorId: q.actorId }) };
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, ...page(q), orderBy: { createdAt: 'desc' }, include: { actor: { select: { fullName: true, email: true } } } }),
    ]);
    return { total, items };
  }

  reports(q: { status?: string }) {
    return this.prisma.report.findMany({ where: q.status ? { status: q.status } : {}, orderBy: { createdAt: 'desc' }, take: 100 });
  }
  async resolveReport(adminId: string, id: string, ip?: string) {
    await this.prisma.report.update({ where: { id }, data: { status: 'RESOLVED' } });
    await this.audit(adminId, 'REPORT_RESOLVED', 'Report', id, {}, ip);
    return { ok: true };
  }

  async confirmCliq(adminId: string, paymentId: string, ip?: string) {
    const r = await this.payments.adminConfirmCliq(paymentId);
    await this.audit(adminId, 'CLIQ_CONFIRMED', 'Payment', paymentId, {}, ip);
    return r;
  }
  async recordFeePayment(adminId: string, storeId: string, amount: number, reference: string, ip?: string) {
    const r = await this.payments.recordFeePayment(storeId, Math.round(amount * 1000), reference);
    await this.audit(adminId, 'STORE_FEE_PAID', 'Store', storeId, { amount, reference }, ip);
    return r;
  }
  async createPayout(adminId: string, storeId: string, ip?: string) {
    const p = await this.payments.createPayout(storeId);
    await this.audit(adminId, 'PAYOUT_CREATED', 'Payout', p.id, { storeId, amount: p.amount.toString() }, ip);
    return p;
  }
  async markPayoutPaid(adminId: string, id: string, reference: string, ip?: string) {
    const p = await this.payments.markPayoutPaid(id, reference);
    await this.audit(adminId, 'PAYOUT_PAID', 'Payout', id, { reference }, ip);
    return p;
  }
}
void toFils;
