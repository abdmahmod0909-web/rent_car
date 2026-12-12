import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SmsService } from '../auth/sms.service';
import { FcmService } from './fcm.service';

export interface NotifyInput {
  type: string; // e.g. BOOKING_STATUS, NEW_MESSAGE, GEOFENCE_EXIT
  title: string;
  body: string;
  data?: Record<string, string | number | boolean | null>;
}
export interface NotifyOptions {
  push?: boolean; // default true
  email?: boolean;
  sms?: boolean;
}

@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);
  private readonly mailer?: nodemailer.Transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
    private readonly fcm: FcmService,
    private readonly sms: SmsService,
    private readonly config: ConfigService,
  ) {
    const url = config.get<string>('SMTP_URL');
    if (url) this.mailer = nodemailer.createTransport(url);
  }

  /** In-app (always) + push/email/SMS as requested. Delivery failures never break the caller. */
  async notify(userId: string, n: NotifyInput, opts: NotifyOptions = {}) {
    const row = await this.prisma.notification.create({
      data: { userId, type: n.type, title: n.title, body: n.body, data: (n.data ?? undefined) as never, channel: 'IN_APP' },
    });
    this.events.emit('notification.created', { userId, notification: row });

    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, phone: true } });
    const tasks: Promise<unknown>[] = [];
    if (opts.push !== false) tasks.push(this.push(userId, n));
    if (opts.email && user?.email) tasks.push(this.email(user.email, n));
    if (opts.sms && user?.phone) tasks.push(this.sms.send(user.phone, `${n.title}: ${n.body}`));
    const results = await Promise.allSettled(tasks);
    for (const r of results) if (r.status === 'rejected') this.log.warn(`Delivery failed: ${r.reason}`);
    return row;
  }

  private async push(userId: string, n: NotifyInput) {
    const tokens = await this.prisma.deviceToken.findMany({ where: { userId }, select: { token: true } });
    if (!tokens.length) return;
    const dead = await this.fcm.send(tokens.map((t) => t.token), n);
    if (dead.length) await this.prisma.deviceToken.deleteMany({ where: { token: { in: dead } } });
  }

  private async email(to: string, n: NotifyInput) {
    if (!this.mailer) {
      this.log.log(`[DEV EMAIL] to ${to}: ${n.title} — ${n.body}`);
      return;
    }
    await this.mailer.sendMail({ from: this.config.get('MAIL_FROM'), to, subject: n.title, text: n.body });
  }

  list(userId: string, take = 50) {
    return this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take });
  }
  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, readAt: null } });
  }
  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }
  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }
  async registerDevice(userId: string, token: string, platform: 'ANDROID' | 'IOS' | 'WEB') {
    await this.prisma.deviceToken.upsert({ where: { token }, create: { userId, token, platform }, update: { userId, platform } });
    return { ok: true };
  }
  async unregisterDevice(userId: string, token: string) {
    await this.prisma.deviceToken.deleteMany({ where: { token, userId } });
    return { ok: true };
  }
}
