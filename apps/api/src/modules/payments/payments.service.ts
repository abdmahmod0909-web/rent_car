import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { LedgerType, Payment, Prisma, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { filsToDecimalString, toFils } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { requireFile } from '../../common/storage/file-type';
import { StorageService } from '../../common/storage/storage.service';
import { feeRules, feeStatus, onlinePayments } from '../../common/store-fees';
import { BOOKING_STATUS_CHANGED, BookingsService, StatusChangedEvent } from '../bookings/bookings.service';
import { ContractsService } from '../contracts/contracts.service';
import { PdfService } from '../contracts/pdf.service';
import { escapeHtml } from '../contracts/render';
import { NotificationsService } from '../notifications/notifications.service';
import type { PaymentProvider, ProviderStatus } from './providers/provider.interface';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
type Method = 'CARD' | 'APPLE_PAY' | 'GOOGLE_PAY' | 'CLIQ' | 'CASH_ON_PICKUP';

/**
 * LEDGER CONVENTIONS (amounts are signed, from the STORE's point of view, in fils):
 *   CHARGE +total          PLATFORM_FEE −fee (reversed with + on refunds)     REFUND −x     PAYOUT −x
 *   STORE_FEE_DEBT −fee    (customer pays the store directly: the store owes the fee once it accepts the booking);
 *                  +fee    (booking cancelled) / +x without a booking (the store paid its fees)
 *   DEPOSIT_CAPTURE +x     (part of the deposit kept for damage)
 *   TAX +tax               informational only (already inside CHARGE) – excluded from balances
 *   DEPOSIT_HOLD +d / DEPOSIT_RELEASE −r   customer-owned money, excluded from the store balance.
 *   Deposit liability = ΣHOLD − ΣRELEASE − ΣCAPTURE.
 * Store balance = Σ(CHARGE, PLATFORM_FEE, REFUND, PAYOUT, DEPOSIT_CAPTURE) over COMPLETED bookings and booking-less rows
 * (payouts), plus every STORE_FEE_DEBT row. Positive = payable to the store; negative = the store owes the platform.
 */
export const STORE_BALANCE_TYPES: LedgerType[] = ['CHARGE', 'PLATFORM_FEE', 'REFUND', 'PAYOUT', 'STORE_FEE_DEBT', 'DEPOSIT_CAPTURE'];

@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) readonly provider: PaymentProvider,
    private readonly bookings: BookingsService,
    private readonly contracts: ContractsService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly pdf: PdfService,
    private readonly config: ConfigService,
  ) {}

  // ───────────────────────── checkout ─────────────────────────

  async availableMethods(bookingId: string, userId: string) {
    const b = await this.ownBooking(bookingId, userId);
    const direct = { method: 'CASH_ON_PICKUP' as Method, provider: 'cash' };
    if (!onlinePayments(this.config)) return [direct];
    return [
      ...this.provider.methods.map((m) => ({ method: m as Method, provider: this.provider.name })),
      ...(this.config.get('CLIQ_ALIAS') ? [{ method: 'CLIQ' as Method, provider: 'cliq', alias: this.config.get('CLIQ_ALIAS') }] : []),
      ...(b.store.allowCashOnPickup ? [direct] : []),
    ];
  }

  async checkout(bookingId: string, userId: string, method: Method, idempotencyKey?: string) {
    const b = await this.ownBooking(bookingId, userId);
    // A retried request (same Idempotency-Key) gets the original result, even after the payment succeeded.
    const key = idempotencyKey ? `${bookingId}:${idempotencyKey}` : `${bookingId}:${randomUUID()}`;
    const same = idempotencyKey ? await this.prisma.payment.findUnique({ where: { idempotencyKey: key } }) : null;
    if (same) return this.view(same);
    if (b.status !== 'PENDING_PAYMENT') throw new ConflictException('This booking is not waiting for payment');
    if (!(await this.contracts.isCustomerSigned(bookingId))) throw new BadRequestException({ code: 'CONTRACT_NOT_SIGNED', message: 'Sign the contract first' });
    const online = onlinePayments(this.config);
    if (!online && method !== 'CASH_ON_PICKUP') throw new BadRequestException('Payment is made directly to the store');
    if (!b.priceBreakdown) throw new NotFoundException();

    const total = toFils(b.priceBreakdown.total.toString());
    const deposit = toFils(b.priceBreakdown.depositAmount.toString());
    const currency = b.priceBreakdown.currency;
    const base = { bookingId, idempotencyKey: key, amount: filsToDecimalString(total + deposit), depositAmount: filsToDecimalString(deposit), currency };

    if (method === 'CASH_ON_PICKUP') {
      if (online && !b.store.allowCashOnPickup) throw new BadRequestException('This store does not accept cash on pickup');
      const p = await this.prisma.payment.create({ data: { ...base, method, provider: 'cash', status: 'PENDING' } });
      await this.prisma.booking.update({ where: { id: bookingId }, data: { paymentMethod: method, expiresAt: null } });
      await this.bookings.transition(bookingId, 'PENDING_APPROVAL', 'SYSTEM', { note: 'Request sent to the store' });
      return this.view(p);
    }

    if (method === 'CLIQ') {
      if (!this.config.get('CLIQ_ALIAS')) throw new BadRequestException('CLIQ is not available');
      const p = await this.prisma.payment.create({ data: { ...base, method, provider: 'cliq', status: 'PENDING', cliqReference: b.reference } });
      await this.prisma.booking.update({ where: { id: bookingId }, data: { paymentMethod: method, expiresAt: new Date(Date.now() + 12 * 3_600_000) } });
      return { ...this.view(p), cliq: { alias: this.config.get('CLIQ_ALIAS'), amount: (total + deposit) / 1000, currency, reference: b.reference } };
    }

    if (!this.provider.methods.includes(method)) throw new BadRequestException(`${method} is not available`);
    if (await this.prisma.payment.count({ where: { bookingId, status: 'CAPTURED' } })) throw new ConflictException('Already paid');
    await this.prisma.payment.updateMany({ where: { bookingId, status: 'PENDING', provider: this.provider.name }, data: { status: 'CANCELLED' } });

    const p = await this.prisma.payment.create({ data: { ...base, method, provider: this.provider.name, status: 'PENDING' } });
    const apiUrl = this.config.get<string>('API_PUBLIC_URL')!;
    const clientUrl = this.config.get<string>('CLIENT_URL')!;
    const result = await this.provider.checkout({
      paymentId: p.id, bookingRef: b.reference, amountFils: total + deposit, currency, method,
      customer: { name: b.customer.fullName, email: b.customer.email, phone: b.customer.phone },
      returnUrl: `${clientUrl}/bookings/${bookingId}?payment=${p.id}`, webhookUrl: `${apiUrl}/api/webhooks/${this.provider.name}`, idempotencyKey: key,
      split: { platformFeeFils: toFils(b.priceBreakdown.platformFeeAmount.toString()), storeAccountId: b.store.stripeAccountId },
    });
    const saved = await this.prisma.payment.update({ where: { id: p.id }, data: { providerRef: result.providerRef, rawResponse: { checkout: result.raw } as never } });
    if (result.status === 'CAPTURED') await this.markCaptured(p.id);
    const fresh = await this.prisma.payment.findUniqueOrThrow({ where: { id: saved.id } });
    return { ...this.view(fresh), checkout: { redirectUrl: result.redirectUrl, widget: result.widget, clientSecret: result.clientSecret } };
  }

  /** The customer came back from the gateway: ask the gateway for the truth (never trust the redirect). */
  async confirm(paymentId: string, userId: string) {
    const p = await this.prisma.payment.findFirst({ where: { id: paymentId, booking: { customerId: userId } } });
    if (!p || !p.providerRef || p.provider !== this.provider.name) throw new NotFoundException();
    if (p.status === 'PENDING') {
      const s = await this.provider.fetchStatus(p.providerRef);
      await this.applyStatus(p.id, s.status, s.providerPaymentId);
    }
    return this.view(await this.prisma.payment.findUniqueOrThrow({ where: { id: p.id } }));
  }

  async submitCliqProof(paymentId: string, userId: string, file: Express.Multer.File | undefined, reference?: string) {
    const p = await this.prisma.payment.findFirst({ where: { id: paymentId, method: 'CLIQ', status: 'PENDING', booking: { customerId: userId } } });
    if (!p) throw new NotFoundException();
    const f = requireFile(file, 'image-or-pdf');
    const key = `payments/${p.id}/proof-${randomUUID()}.${f.ext}`;
    await this.storage.put(key, f.buffer, f.mime);
    await this.prisma.payment.update({ where: { id: p.id }, data: { cliqProofKey: key, cliqReference: reference?.slice(0, 100) || p.cliqReference } });
    const admins = await this.prisma.user.findMany({ where: { role: 'PLATFORM_ADMIN', status: 'ACTIVE' }, select: { id: true } });
    await Promise.all(admins.map((a) => this.notifications.notify(a.id, { type: 'CLIQ_PROOF', title: 'CliQ payment to confirm', body: `A CliQ transfer proof was uploaded (${p.cliqReference}).`, data: { paymentId: p.id } })));
    return { ok: true };
  }

  async adminConfirmCliq(paymentId: string) {
    const p = await this.prisma.payment.findFirst({ where: { id: paymentId, method: 'CLIQ', status: 'PENDING' } });
    if (!p) throw new NotFoundException('No pending CliQ payment');
    await this.markCaptured(p.id);
    return this.view(await this.prisma.payment.findUniqueOrThrow({ where: { id: p.id } }));
  }

  async forBooking(bookingId: string, userId: string, role: Role) {
    await this.bookings.actorKind(bookingId, { id: userId, role });
    const rows = await this.prisma.payment.findMany({ where: { bookingId }, orderBy: { createdAt: 'desc' }, include: { refunds: true } });
    return rows.map((r) => ({ ...this.view(r), refunds: r.refunds.map((x) => ({ id: x.id, amount: x.amount, reason: x.reason, createdAt: x.createdAt })) }));
  }

  // ───────────────────────── webhooks ─────────────────────────

  async handleWebhook(providerName: string, raw: Buffer, headers: Record<string, string | string[] | undefined>) {
    if (providerName !== this.provider.name) throw new NotFoundException();
    let ev;
    try {
      ev = this.provider.parseWebhook(raw, headers);
    } catch (e) {
      this.log.warn(`Rejected ${providerName} webhook: ${(e as Error).message}`);
      throw new ForbiddenException('Invalid webhook');
    }
    if (!ev) return { ok: true, ignored: true };
    try {
      await this.prisma.webhookEvent.create({ data: { provider: providerName, eventId: ev.eventId, payload: { paymentId: ev.paymentId, providerRef: ev.providerRef, status: ev.status } } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { ok: true, duplicate: true }; // idempotent
      throw e;
    }
    const p = await this.prisma.payment.findFirst({ where: { OR: [...(ev.paymentId ? [{ id: ev.paymentId }] : []), ...(ev.providerRef ? [{ providerRef: ev.providerRef }] : [])] } });
    if (p) await this.applyStatus(p.id, ev.status, ev.providerRef);
    return { ok: true };
  }

  private async applyStatus(paymentId: string, status: ProviderStatus, providerPaymentId?: string) {
    if (status === 'CAPTURED') await this.markCaptured(paymentId, providerPaymentId);
    else if (status === 'FAILED') await this.prisma.payment.updateMany({ where: { id: paymentId, status: 'PENDING' }, data: { status: 'FAILED' } });
  }

  // ───────────────────────── ledger ─────────────────────────

  private entry(type: LedgerType, fils: number, ctx: { bookingId?: string; paymentId?: string; storeId?: string; payoutId?: string; memo?: string; currency?: string }) {
    return this.prisma.ledgerEntry.create({ data: { type, amount: filsToDecimalString(fils), ...ctx } });
  }

  /** Idempotent: only the first call that flips PENDING→CAPTURED writes the ledger and advances the booking. */
  async markCaptured(paymentId: string, providerPaymentId?: string) {
    const flipped = await this.prisma.payment.updateMany({
      where: { id: paymentId, status: { in: ['PENDING', 'AUTHORIZED'] } },
      data: { status: 'CAPTURED', depositStatus: 'HELD', ...(providerPaymentId && { providerRef: providerPaymentId }) },
    });
    if (!flipped.count) return;
    const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { booking: { include: { priceBreakdown: true } } } });
    const bd = p.booking.priceBreakdown!;
    const ctx = { bookingId: p.bookingId, paymentId: p.id, storeId: p.booking.storeId, currency: p.currency };
    await this.entry('CHARGE', toFils(bd.total.toString()), ctx);
    await this.entry('PLATFORM_FEE', -toFils(bd.platformFeeAmount.toString()), { ...ctx, memo: `${bd.platformFeePercent}% platform fee` });
    if (bd.taxAmount.gt(0)) await this.entry('TAX', toFils(bd.taxAmount.toString()), { ...ctx, memo: 'Included in CHARGE; owed by the store to the tax authority' });
    if (bd.depositAmount.gt(0)) await this.entry('DEPOSIT_HOLD', toFils(bd.depositAmount.toString()), ctx);

    if (p.booking.status === 'PENDING_PAYMENT') {
      await this.prisma.booking.update({ where: { id: p.bookingId }, data: { paymentMethod: p.method, expiresAt: null } });
      await this.bookings.transition(p.bookingId, 'PENDING_APPROVAL', 'SYSTEM', { note: `Paid by ${p.method}` });
    } else {
      // Paid after the booking expired or was cancelled: give everything back.
      this.log.warn(`Payment ${p.id} captured for booking in status ${p.booking.status}; refunding`);
      await this.refundBooking(p.bookingId, toFils(bd.total.toString()), 'Payment received after the booking was closed');
    }
  }

  // ───────────────────────── refunds & deposit ─────────────────────────

  @OnEvent(BOOKING_STATUS_CHANGED, { async: false })
  async onBookingStatus(ev: StatusChangedEvent) {
    try {
      if (ev.to === 'CANCELLED' || ev.to === 'REJECTED') {
        await this.refundBooking(ev.bookingId, ev.refundFils ?? 0, `Booking ${ev.to.toLowerCase()}`);
        await this.cancelDirectPayment(ev.bookingId);
      } else if (ev.to === 'CONFIRMED') await this.recordStoreFee(ev.bookingId);
      else if (ev.to === 'ACTIVE') await this.recordCashOnHandover(ev.bookingId);
      else if (ev.to === 'COMPLETED') {
        await this.settleDeposit(ev.bookingId, ev.depositDeductionFils ?? 0);
        const { storeId } = await this.prisma.booking.findUniqueOrThrow({ where: { id: ev.bookingId }, select: { storeId: true } });
        await this.syncDebt(storeId); // online earnings count from now on and offset fees owed
      }
    } catch (e) {
      // Money movements must never be lost silently: leave an audit trail an admin can act on.
      this.log.error(`Payment side-effect for ${ev.to} on ${ev.bookingId} failed: ${(e as Error).message}`);
      await this.prisma.auditLog.create({ data: { action: 'PAYMENT_SIDE_EFFECT_FAILED', entity: 'Booking', entityId: ev.bookingId, meta: { to: ev.to, error: (e as Error).message } } });
    }
  }

  /** Refund `rentalFils` of the rental plus the whole (not yet released) deposit. */
  async refundBooking(bookingId: string, rentalFils: number, reason: string) {
    const p = await this.prisma.payment.findFirst({ where: { bookingId, provider: { not: 'cash' }, status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } }, include: { booking: { include: { priceBreakdown: true } } } });
    if (!p) return null; // nothing was captured by the platform (unpaid, or paid to the store)
    const bd = p.booking.priceBreakdown!;
    const total = toFils(bd.total.toString());
    const fee = toFils(bd.platformFeeAmount.toString());
    const deposit = toFils(bd.depositAmount.toString());

    const sum = async (type: LedgerType) => Math.abs(toFils((await this.prisma.ledgerEntry.aggregate({ where: { bookingId, type }, _sum: { amount: true } }))._sum.amount?.toString() ?? '0'));
    const rental = Math.max(0, Math.min(rentalFils, total - (await sum('REFUND'))));
    const dep = Math.max(0, deposit - (await sum('DEPOSIT_RELEASE')) - (await sum('DEPOSIT_CAPTURE')));
    const amount = rental + dep;
    if (amount <= 0) return null;

    const manual = p.provider === 'cliq';
    const out = manual ? { providerRef: null } : await this.provider.refund(p.providerRef!, amount, p.currency, reason);
    const ctx = { bookingId, paymentId: p.id, storeId: p.booking.storeId, currency: p.currency };
    await this.prisma.refund.create({ data: { bookingId, paymentId: p.id, amount: filsToDecimalString(amount), reason: manual ? `${reason} (MANUAL CliQ transfer required)` : reason, providerRef: out.providerRef } });
    if (rental) {
      await this.entry('REFUND', -rental, { ...ctx, memo: reason });
      const feeBack = total ? Math.round((fee * rental) / total) : 0;
      if (feeBack) await this.entry('PLATFORM_FEE', feeBack, { ...ctx, memo: 'Fee reversed on refund' });
    }
    if (dep) await this.entry('DEPOSIT_RELEASE', -dep, { ...ctx, memo: reason });
    const refunded = (await this.prisma.refund.aggregate({ where: { paymentId: p.id }, _sum: { amount: true } }))._sum.amount ?? new Prisma.Decimal(0);
    await this.prisma.payment.update({ where: { id: p.id }, data: { status: refunded.gte(p.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED', depositStatus: 'RELEASED' } });
    await this.notifications.notify(p.booking.customerId, { type: 'REFUND', title: 'Refund issued', body: `${(amount / 1000).toFixed(3)} ${p.currency} refunded for booking ${p.booking.reference}${manual ? ' (bank transfer to follow)' : ''}.`, data: { bookingId } }, { email: true });
    return { amountFils: amount, manual };
  }

  /** Booking completed: give back the deposit minus any documented damage deduction. */
  async settleDeposit(bookingId: string, deductionFils: number) {
    if (await this.prisma.ledgerEntry.count({ where: { bookingId, type: { in: ['DEPOSIT_RELEASE', 'DEPOSIT_CAPTURE'] } } })) return; // already settled
    const p = await this.prisma.payment.findFirst({ where: { bookingId, status: 'CAPTURED' }, include: { booking: { include: { priceBreakdown: true } } } });
    if (!p) return;
    const deposit = toFils(p.booking.priceBreakdown!.depositAmount.toString());
    if (deposit <= 0) return;
    const keep = Math.min(deductionFils, deposit);
    const give = deposit - keep;
    if (p.provider === 'cash') { // the store holds the deposit and hands it back itself
      await this.prisma.payment.update({ where: { id: p.id }, data: { depositStatus: keep > 0 ? 'CAPTURED' : 'RELEASED' } });
      await this.notifications.notify(p.booking.customerId, { type: 'DEPOSIT', title: 'Deposit to collect from the store', body: `The store returns ${(give / 1000).toFixed(3)} ${p.currency} of your deposit to you directly${keep ? `; ${(keep / 1000).toFixed(3)} kept for damage` : ''}.`, data: { bookingId } }, { email: true });
      return;
    }
    const ctx = { bookingId, paymentId: p.id, storeId: p.booking.storeId, currency: p.currency };
    if (give > 0) {
      const manual = p.provider === 'cliq';
      const out = manual ? { providerRef: null } : await this.provider.refund(p.providerRef!, give, p.currency, 'Deposit release');
      await this.prisma.refund.create({ data: { bookingId, paymentId: p.id, amount: filsToDecimalString(give), reason: manual ? 'Deposit release (MANUAL CliQ transfer required)' : 'Deposit release', providerRef: out.providerRef } });
      await this.entry('DEPOSIT_RELEASE', -give, ctx);
    }
    if (keep > 0) await this.entry('DEPOSIT_CAPTURE', keep, { ...ctx, memo: 'Kept for documented damage' });
    await this.prisma.payment.update({ where: { id: p.id }, data: { depositStatus: keep > 0 ? 'CAPTURED' : 'RELEASED' } });
    await this.notifications.notify(p.booking.customerId, { type: 'DEPOSIT', title: keep ? 'Deposit partly released' : 'Deposit released', body: keep ? `${(give / 1000).toFixed(3)} ${p.currency} returned; ${(keep / 1000).toFixed(3)} kept for damage.` : `Your ${(deposit / 1000).toFixed(3)} ${p.currency} deposit is on its way back.`, data: { bookingId } }, { email: true });
  }

  /** The store accepted a booking the customer pays for directly, so it now owes the platform fee. Safe to call twice. */
  private async recordStoreFee(bookingId: string) {
    if (await this.prisma.payment.count({ where: { bookingId, provider: { not: 'cash' }, status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } } })) return; // fee already taken from the online payment
    if (await this.prisma.ledgerEntry.count({ where: { bookingId, type: 'STORE_FEE_DEBT' } })) return;
    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { priceBreakdown: true, store: { select: { ownerId: true } } } });
    const fee = toFils(b.priceBreakdown?.platformFeeAmount.toString() ?? '0');
    if (fee <= 0) return;
    const currency = b.priceBreakdown!.currency;
    await this.entry('STORE_FEE_DEBT', -fee, { bookingId, storeId: b.storeId, currency, memo: 'Platform fee: customer pays the store directly' });
    await this.syncDebt(b.storeId);
    const s = await feeStatus(this.prisma, feeRules(this.config), b.storeId);
    const warn = s.payBy ? ` Pay by ${s.payBy.toISOString().slice(0, 10)} or your cars will be hidden from customers.` : '';
    await this.notifications.notify(b.store.ownerId, { type: 'STORE_FEE', title: 'Platform fee added', body: `${(fee / 1000).toFixed(3)} ${currency} for booking ${b.reference}. You now owe ${s.owed.toFixed(3)} ${currency}.${warn}` });
  }

  /** A cancelled booking costs the store nothing: close the unpaid request and take the fee back. */
  private async cancelDirectPayment(bookingId: string) {
    await this.prisma.payment.updateMany({ where: { bookingId, provider: 'cash', status: 'PENDING' }, data: { status: 'CANCELLED' } });
    const sum = await this.prisma.ledgerEntry.aggregate({ where: { bookingId, type: 'STORE_FEE_DEBT' }, _sum: { amount: true } });
    const owed = -toFils(sum._sum.amount?.toString() ?? '0');
    if (owed <= 0) return;
    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { storeId: true } });
    await this.entry('STORE_FEE_DEBT', owed, { bookingId, storeId: b.storeId, memo: 'Fee reversed: booking cancelled' });
    await this.syncDebt(b.storeId);
  }

  /** The platform received a store's fee payment (outside the app). Locks the store so a double click cannot count twice. */
  async recordFeePayment(storeId: string, amountFils: number, reference: string) {
    const ownerId = await this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ ownerId: string }[]>`SELECT "ownerId" FROM "Store" WHERE id = ${storeId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Store not found');
      const owed = -(await this.storeBalance(storeId, tx));
      if (amountFils > owed) throw new BadRequestException(owed > 0 ? `This store owes only ${(owed / 1000).toFixed(3)}` : 'This store owes nothing');
      await tx.ledgerEntry.create({ data: { type: 'STORE_FEE_DEBT', amount: filsToDecimalString(amountFils), storeId, memo: `Fee payment received: ${reference}` } });
      await this.syncDebt(storeId, tx);
      return row.ownerId;
    });
    const s = await feeStatus(this.prisma, feeRules(this.config), storeId);
    await this.notifications.notify(ownerId, { type: 'STORE_FEE', title: 'Fee payment received', body: `We received ${(amountFils / 1000).toFixed(3)}. ${s.owed > 0 ? `You still owe ${s.owed.toFixed(3)}.` : 'You owe nothing.'}` });
    return s;
  }

  /** Direct payment: the car was handed over, so the store has collected its money. */
  private async recordCashOnHandover(bookingId: string) {
    const p = await this.prisma.payment.findFirst({ where: { bookingId, method: 'CASH_ON_PICKUP', status: 'PENDING' }, include: { booking: { include: { priceBreakdown: true } } } });
    if (!p) return;
    const flipped = await this.prisma.payment.updateMany({ where: { id: p.id, status: 'PENDING' }, data: { status: 'CAPTURED', depositStatus: 'HELD_BY_STORE' } });
    if (!flipped.count) return;
    const bd = p.booking.priceBreakdown!;
    if (bd.taxAmount.gt(0)) await this.entry('TAX', toFils(bd.taxAmount.toString()), { bookingId, paymentId: p.id, storeId: p.booking.storeId, currency: p.currency });
    await this.recordStoreFee(bookingId); // bookings accepted before fees were charged on acceptance
  }

  // ───────────────────────── balances & payouts ─────────────────────────

  async storeBalance(storeId: string, db: Prisma.TransactionClient = this.prisma): Promise<number> {
    const agg = await db.ledgerEntry.aggregate({
      where: { storeId, type: { in: STORE_BALANCE_TYPES }, OR: [{ type: 'STORE_FEE_DEBT' }, { bookingId: null }, { booking: { status: 'COMPLETED' } }] },
      _sum: { amount: true },
    });
    return toFils(agg._sum.amount?.toString() ?? '0');
  }

  /** Keeps Store.platformDebt (what the store owes us) in step with the ledger. */
  async syncDebt(storeId: string, db: Prisma.TransactionClient = this.prisma) {
    const owed = Math.max(0, -(await this.storeBalance(storeId, db)));
    await db.store.update({ where: { id: storeId }, data: { platformDebt: filsToDecimalString(owed) } });
  }

  /** Admin: pay the store everything it is owed for completed rentals (minus fees on cash orders). */
  async createPayout(storeId: string) {
    const amount = await this.storeBalance(storeId);
    if (amount <= 0) throw new BadRequestException('Nothing to pay out');
    const payout = await this.prisma.payout.create({ data: { storeId, amount: filsToDecimalString(amount), status: 'PENDING' } });
    await this.entry('PAYOUT', -amount, { storeId, payoutId: payout.id, memo: 'Payout created' });
    await this.syncDebt(storeId);
    return payout;
  }

  async markPayoutPaid(payoutId: string, reference: string) {
    const r = await this.prisma.payout.updateMany({ where: { id: payoutId, status: 'PENDING' }, data: { status: 'PAID', paidAt: new Date(), reference } });
    if (!r.count) throw new NotFoundException('No pending payout');
    return this.prisma.payout.findUniqueOrThrow({ where: { id: payoutId } });
  }

  // ───────────────────────── receipts ─────────────────────────

  async receiptUrl(bookingId: string, userId: string, role: Role) {
    const kind = await this.bookings.actorKind(bookingId, { id: userId, role });
    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { priceBreakdown: true, store: true, customer: true, car: true, payments: { where: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'PENDING'] } }, take: 1, orderBy: { createdAt: 'desc' } } } });
    if (!b.priceBreakdown) throw new NotFoundException();
    const bd = b.priceBreakdown;
    const forStore = kind === 'OWNER';
    const rows: [string, string][] = [
      ['Rental', bd.subtotal.toString()], ['Discount', `-${bd.discountTotal}`], [`Tax (${bd.taxPercent}%)`, bd.taxAmount.toString()],
      ['Delivery', bd.deliveryFee.toString()], ['Total', bd.total.toString()], ['Refundable deposit', bd.depositAmount.toString()],
      ['Total including deposit', bd.total.add(bd.depositAmount).toString()],
      ...(forStore ? ([[`Platform fee (${bd.platformFeePercent}%)`, `-${bd.platformFeeAmount}`], ['Net to store', bd.storeNet.toString()]] as [string, string][]) : []),
    ];
    const html = `<h1>${forStore ? 'Store statement' : 'Invoice / receipt'} ${escapeHtml(b.reference)}</h1>
<p>Date: ${new Date().toISOString().slice(0, 10)}</p>
<p>Store: ${escapeHtml(b.store.name)} (CR ${escapeHtml(b.store.commercialRegNumber)})</p>
<p>Customer: ${escapeHtml(b.customer.fullName)}</p>
<p>Vehicle: ${escapeHtml(`${b.car.brand} ${b.car.model} ${b.car.year}`)}</p>
<p>Period: ${b.startAt.toISOString().slice(0, 16)} to ${b.endAt.toISOString().slice(0, 16)}</p>
<p>Payment: ${b.payments[0]?.method ?? '-'} (${b.payments[0]?.status ?? '-'})</p>
<table>${rows.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)} ${bd.currency}</td></tr>`).join('')}</table>`;
    const buf = await this.pdf.render(`Receipt ${b.reference}`, html, [], { footer: `Rentee ${b.reference}` });
    const key = `receipts/${bookingId}/${forStore ? 'store' : 'customer'}-${randomUUID()}.pdf`;
    await this.storage.put(key, buf, 'application/pdf');
    return { url: await this.storage.signedUrl(key, 600) };
  }

  // ───────────────────────── helpers ─────────────────────────

  private async ownBooking(bookingId: string, userId: string) {
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, customerId: userId }, include: { priceBreakdown: true, store: true, customer: true } });
    if (!b) throw new NotFoundException('Booking not found');
    return b;
  }

  private view(p: Payment) {
    return { id: p.id, bookingId: p.bookingId, method: p.method, provider: p.provider, status: p.status, amount: p.amount, depositAmount: p.depositAmount, currency: p.currency, cliqReference: p.cliqReference, createdAt: p.createdAt };
  }
}
