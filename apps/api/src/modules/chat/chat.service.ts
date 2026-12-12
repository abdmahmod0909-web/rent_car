import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, Role } from '@prisma/client';
import type { CreateConversationInput, CreateOfferInput } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { requireFile } from '../../common/storage/file-type';
import { StorageService } from '../../common/storage/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PresenceService } from './presence.service';

export const CHAT_EVENT = 'chat.event';
export interface ChatEvent { userIds: string[]; name: string; payload: unknown }

const msgInclude = { offer: true } satisfies Prisma.MessageInclude;
type MessageRow = Prisma.MessageGetPayload<{ include: typeof msgInclude }>;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly events: EventEmitter2,
    private readonly notifications: NotificationsService,
    private readonly presence: PresenceService,
  ) {}

  private emit(userIds: string[], name: string, payload: unknown) {
    this.events.emit(CHAT_EVENT, { userIds, name, payload } satisfies ChatEvent);
  }

  // ───────────────────────── conversations ─────────────────────────

  async open(user: { id: string; role: Role }, dto: CreateConversationInput) {
    let customerId: string, storeId: string, carId: string | null = null, bookingId: string | null = null;
    if (dto.bookingId) {
      const b = await this.prisma.booking.findFirst({
        where: { id: dto.bookingId, OR: [{ customerId: user.id }, { store: { ownerId: user.id } }] }, select: { id: true, customerId: true, storeId: true, carId: true },
      });
      if (!b) throw new NotFoundException('Booking not found');
      ({ customerId, storeId, carId } = b);
      bookingId = b.id;
    } else {
      if (user.role !== 'CUSTOMER') throw new ForbiddenException('Only customers start a chat from a car page');
      customerId = user.id;
      if (dto.carId) {
        const car = await this.prisma.car.findFirst({ where: { id: dto.carId, deletedAt: null, store: { status: 'APPROVED' } }, select: { id: true, storeId: true } });
        if (!car) throw new NotFoundException('Car not found');
        storeId = car.storeId; carId = car.id;
      } else {
        const s = await this.prisma.store.findFirst({ where: { id: dto.storeId, status: 'APPROVED' }, select: { id: true } });
        if (!s) throw new NotFoundException('Store not found');
        storeId = s.id;
      }
    }
    await this.assertNotBlocked(customerId, (await this.prisma.store.findUniqueOrThrow({ where: { id: storeId } })).ownerId);
    const existing = await this.prisma.conversation.findFirst({ where: { customerId, storeId, carId } });
    const conv = existing ?? (await this.prisma.conversation.create({ data: { customerId, storeId, carId, bookingId } }));
    if (existing && bookingId && !existing.bookingId) await this.prisma.conversation.update({ where: { id: existing.id }, data: { bookingId } });
    return this.summary(conv.id, user.id);
  }

  async list(user: { id: string; role: Role }) {
    const convs = await this.prisma.conversation.findMany({
      where: user.role === 'RENTAL_OWNER' ? { store: { ownerId: user.id } } : { customerId: user.id }, orderBy: { lastMessageAt: 'desc' }, take: 100, select: { id: true },
    });
    return Promise.all(convs.map((c) => this.summary(c.id, user.id)));
  }

  private async summary(conversationId: string, viewerId: string) {
    const c = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
      include: { customer: { select: { id: true, fullName: true } }, store: { select: { id: true, name: true, ownerId: true, logoKey: true } }, car: { select: { id: true, brand: true, model: true, year: true } } },
    });
    const last = await this.prisma.message.findFirst({ where: { conversationId }, orderBy: { createdAt: 'desc' }, include: msgInclude });
    const unread = await this.prisma.message.count({ where: { conversationId, senderId: { not: viewerId }, readAt: null } });
    return {
      id: c.id, car: c.car, bookingId: c.bookingId, lastMessageAt: c.lastMessageAt, unread,
      customer: c.customer, store: { id: c.store.id, name: c.store.name, logoUrl: c.store.logoKey ? await this.storage.signedUrl(c.store.logoKey) : null },
      counterpart: viewerId === c.customerId ? { id: c.store.ownerId, name: c.store.name } : { id: c.customer.id, name: c.customer.fullName },
      lastMessage: last ? await this.out(last) : null,
    };
  }

  /** Loads a conversation the user takes part in (404 for everyone else) and who the other side is. */
  async access(conversationId: string, userId: string) {
    const c = await this.prisma.conversation.findFirst({
      where: { id: conversationId, OR: [{ customerId: userId }, { store: { ownerId: userId } }] }, include: { store: { select: { ownerId: true, name: true } } },
    });
    if (!c) throw new NotFoundException('Conversation not found');
    const otherId = userId === c.customerId ? c.store.ownerId : c.customerId;
    return { conv: c, otherId, isCustomer: userId === c.customerId };
  }

  // ───────────────────────── messages ─────────────────────────

  async messages(conversationId: string, userId: string, before?: string, limit = 50) {
    await this.access(conversationId, userId);
    const cursor = before ? await this.prisma.message.findUnique({ where: { id: before }, select: { createdAt: true } }) : null;
    const rows = await this.prisma.message.findMany({
      where: { conversationId, ...(cursor && { createdAt: { lt: cursor.createdAt } }) }, orderBy: { createdAt: 'desc' }, take: Math.min(limit, 100), include: msgInclude,
    });
    return Promise.all(rows.reverse().map((m) => this.out(m)));
  }

  async sendText(conversationId: string, userId: string, body: string) {
    const { otherId } = await this.access(conversationId, userId);
    await this.assertNotBlocked(userId, otherId);
    return this.create(conversationId, userId, otherId, { type: 'TEXT', body });
  }

  async sendImage(conversationId: string, userId: string, file: Express.Multer.File | undefined) {
    const { otherId } = await this.access(conversationId, userId);
    await this.assertNotBlocked(userId, otherId);
    const f = requireFile(file, 'image');
    const key = `chat/${conversationId}/${crypto.randomUUID()}.${f.ext}`;
    await this.storage.put(key, f.buffer, f.mime);
    return this.create(conversationId, userId, otherId, { type: 'IMAGE', imageKey: key });
  }

  async sendOfferRequest(conversationId: string, userId: string, req: { carId: string; startAt: Date; endAt: Date; note?: string }) {
    const { otherId, isCustomer, conv } = await this.access(conversationId, userId);
    if (!isCustomer) throw new ForbiddenException('Only customers request offers');
    await this.assertNotBlocked(userId, otherId);
    const car = await this.prisma.car.findFirst({ where: { id: req.carId, storeId: conv.storeId, deletedAt: null } });
    if (!car) throw new BadRequestException('Unknown car');
    const body = JSON.stringify({ carId: car.id, carName: `${car.brand} ${car.model}`, startAt: req.startAt, endAt: req.endAt, note: req.note ?? null });
    return this.create(conversationId, userId, otherId, { type: 'OFFER_REQUEST', body });
  }

  private async create(conversationId: string, senderId: string, recipientId: string, data: { type: 'TEXT' | 'IMAGE' | 'OFFER' | 'OFFER_REQUEST'; body?: string; imageKey?: string; offerId?: string }) {
    const m = await this.prisma.message.create({ data: { conversationId, senderId, ...data }, include: msgInclude });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: m.createdAt } });
    const out = await this.out(m);
    this.emit([senderId, recipientId], 'message:new', out);
    // Offline → push; online users already got the socket event.
    if (!this.presence.isOnline(recipientId)) {
      const sender = await this.prisma.user.findUniqueOrThrow({ where: { id: senderId }, select: { fullName: true } });
      const preview = data.type === 'TEXT' ? data.body!.slice(0, 120) : data.type === 'IMAGE' ? '📷 Photo' : data.type === 'OFFER' ? '🏷️ Special offer' : 'Offer request';
      await this.notifications.notify(recipientId, { type: 'NEW_MESSAGE', title: sender.fullName, body: preview, data: { conversationId } });
    }
    return out;
  }

  async markRead(conversationId: string, userId: string) {
    const { otherId } = await this.access(conversationId, userId);
    const now = new Date();
    const r = await this.prisma.message.updateMany({ where: { conversationId, senderId: { not: userId }, readAt: null }, data: { readAt: now } });
    if (r.count) this.emit([otherId], 'message:read', { conversationId, readerId: userId, readAt: now });
    return { updated: r.count };
  }

  typing(conversationId: string, userId: string, otherId: string, typing: boolean) {
    this.emit([otherId], 'typing', { conversationId, userId, typing });
  }

  // ───────────────────────── offers ─────────────────────────

  async createOffer(conversationId: string, ownerId: string, dto: CreateOfferInput) {
    const { conv, otherId, isCustomer } = await this.access(conversationId, ownerId);
    if (isCustomer) throw new ForbiddenException('Only the store can send offers');
    await this.assertNotBlocked(ownerId, otherId);
    const car = await this.prisma.car.findFirst({ where: { id: dto.carId, storeId: conv.storeId, deletedAt: null } });
    if (!car) throw new BadRequestException('Unknown car');
    if (dto.startAt.getTime() < Date.now()) throw new BadRequestException('Offer dates must be in the future');
    const offer = await this.prisma.offer.create({
      data: {
        conversationId, storeId: conv.storeId, carId: car.id, startAt: dto.startAt, endAt: dto.endAt, customPrice: dto.customPrice, discountType: dto.discountType, discountValue: dto.discountValue,
        note: dto.note, expiresAt: new Date(Date.now() + dto.expiresInHours * 3_600_000),
      },
    });
    return this.create(conversationId, ownerId, otherId, { type: 'OFFER', offerId: offer.id });
  }

  /** Accepting does not create a booking: it unlocks the offer so the booking flow can use it (the server re-validates it there). */
  async respondToOffer(offerId: string, userId: string, accept: boolean) {
    const offer = await this.prisma.offer.findUnique({ where: { id: offerId }, include: { conversation: { include: { store: { select: { ownerId: true } } } } } });
    if (!offer || offer.conversation.customerId !== userId) throw new NotFoundException('Offer not found');
    if (offer.status !== 'PENDING') throw new ConflictException(`Offer is already ${offer.status.toLowerCase()}`);
    if (offer.expiresAt < new Date()) {
      await this.prisma.offer.update({ where: { id: offerId }, data: { status: 'EXPIRED' } });
      throw new ConflictException('Offer has expired');
    }
    const updated = await this.prisma.offer.update({ where: { id: offerId }, data: { status: accept ? 'ACCEPTED' : 'DECLINED' } });
    const ownerId = offer.conversation.store.ownerId;
    this.emit([userId, ownerId], 'offer:updated', { offerId, conversationId: offer.conversationId, status: updated.status });
    await this.notifications.notify(ownerId, { type: 'OFFER_RESPONSE', title: accept ? 'Offer accepted' : 'Offer declined', body: accept ? 'The customer accepted your offer.' : 'The customer declined your offer.', data: { conversationId: offer.conversationId, offerId } });
    return {
      offer: updated,
      ...(accept && { bookingPrefill: { carId: offer.carId, start: offer.startAt, end: offer.endAt, offerId } }),
    };
  }

  // ───────────────────────── block / report ─────────────────────────

  async block(userId: string, targetId: string, reason?: string) {
    if (userId === targetId) throw new BadRequestException('You cannot block yourself');
    if (!(await this.prisma.user.count({ where: { id: targetId } }))) throw new NotFoundException();
    await this.prisma.userBlock.upsert({ where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } }, create: { blockerId: userId, blockedId: targetId, reason }, update: {} });
    return { ok: true };
  }
  async unblock(userId: string, targetId: string) {
    await this.prisma.userBlock.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
    return { ok: true };
  }
  async report(userId: string, targetId: string, reason: string, conversationId?: string) {
    if (userId === targetId) throw new BadRequestException();
    if (!(await this.prisma.user.count({ where: { id: targetId } }))) throw new NotFoundException();
    const r = await this.prisma.report.create({ data: { reporterId: userId, targetUserId: targetId, reason, conversationId } });
    const admins = await this.prisma.user.findMany({ where: { role: 'PLATFORM_ADMIN', status: 'ACTIVE' }, select: { id: true } });
    await Promise.all(admins.map((a) => this.notifications.notify(a.id, { type: 'USER_REPORTED', title: 'User reported', body: reason.slice(0, 120), data: { reportId: r.id } }, { push: false })));
    return { ok: true, id: r.id };
  }

  private async assertNotBlocked(a: string, b: string) {
    const n = await this.prisma.userBlock.count({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } });
    if (n) throw new ForbiddenException('You cannot message this user');
  }

  private async out(m: MessageRow) {
    return {
      id: m.id, conversationId: m.conversationId, senderId: m.senderId, type: m.type, body: m.body,
      imageUrl: m.imageKey ? await this.storage.signedUrl(m.imageKey, 3600) : null,
      offer: m.offer && { id: m.offer.id, carId: m.offer.carId, startAt: m.offer.startAt, endAt: m.offer.endAt, customPrice: m.offer.customPrice, discountType: m.offer.discountType, discountValue: m.offer.discountValue, note: m.offer.note, expiresAt: m.offer.expiresAt, status: m.offer.expiresAt < new Date() && m.offer.status === 'PENDING' ? 'EXPIRED' : m.offer.status },
      readAt: m.readAt, createdAt: m.createdAt,
    };
  }
}
