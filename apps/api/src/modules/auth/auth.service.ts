import { BadRequestException, ForbiddenException, Injectable, Logger, UnauthorizedException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomInt, randomUUID } from 'crypto';
import type { LoginInput, RegisterInput } from '@rentgo/shared';
import { durationToMs, Env } from '../../common/config/env';
import { FieldCryptoService } from '../../common/crypto/field-crypto.service';
import { MailService } from '../../common/mail/mail.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SmsService } from './sms.service';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

const OTP_TTL_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_PER_DAY = 10; // per address and per account: protects inboxes and the mail quota
// Pre-computed hash so unknown-user logins cost the same as real ones (no user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12);

export function normalizePhone(p: string) {
  return p.replace(/[\s-]/g, '');
}

export function toPublicUser(u: User) {
  const { passwordHash: _p, ...rest } = u;
  return rest;
}

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly sms: SmsService,
    private readonly crypto: FieldCryptoService,
    private readonly mail: MailService,
  ) {}

  async register(input: RegisterInput, meta: ClientMeta) {
    const email = input.email?.trim().toLowerCase();
    const phone = input.phone ? normalizePhone(input.phone) : undefined;
    const exists = await this.prisma.user.findFirst({
      where: { OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] },
      select: { id: true },
    });
    if (exists) throw new ConflictException('Account already exists');

    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          fullName: input.fullName.trim(),
          email,
          phone,
          passwordHash: await bcrypt.hash(input.password, 12),
          role: input.role, // schema restricts to CUSTOMER | RENTAL_OWNER; admins are created via seed/CLI only
          locale: input.locale,
          status: phone ? 'PENDING_VERIFICATION' : 'ACTIVE',
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('Account already exists');
      throw e;
    }
    // The account exists either way; a missing SMS provider must not fail the sign-up.
    if (phone) await this.requestOtp(phone).catch((e) => this.log.warn(`No SMS code sent: ${(e as Error).message}`));
    return { user: toPublicUser(user), ...(await this.issueTokens(user, meta)) };
  }

  async login(input: LoginInput, meta: ClientMeta) {
    const id = input.identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: id.includes('@') ? { email: id.toLowerCase() } : { phone: normalizePhone(id) },
    });
    const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.passwordHash || !ok) throw new UnauthorizedException('Invalid credentials');
    this.assertNotBlocked(user);
    return { user: toPublicUser(user), ...(await this.issueTokens(user, meta)) };
  }

  // ───────── one-time codes ─────────

  private async issueCode(target: string, userId: string | undefined, deliver: (code: string) => Promise<void>) {
    const since = (ms: number) => ({ gt: new Date(Date.now() - ms) });
    // Cool-down: one code per 60s per phone number or email address.
    if (await this.prisma.otpCode.findFirst({ where: { target, createdAt: since(60_000) }, select: { id: true } })) {
      throw new BadRequestException('Please wait a minute before requesting another code');
    }
    const today = await this.prisma.otpCode.count({ where: { createdAt: since(86_400_000), OR: [{ target }, ...(userId ? [{ userId }] : [])] } });
    if (today >= OTP_MAX_PER_DAY) throw new BadRequestException('Too many codes requested today. Try again tomorrow.');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const row = await this.prisma.otpCode.create({
      data: { target, userId, codeHash: this.crypto.hmac(`${target}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
    });
    try {
      await deliver(code);
    } catch (e) {
      await this.prisma.otpCode.delete({ where: { id: row.id } }); // nothing arrived, so allow an immediate retry
      throw e;
    }
    return { sent: true };
  }

  /** Throws unless `code` is the newest valid code for `target`. Each try is counted before comparing, so parallel guesses cannot exceed the limit. */
  private async consumeCode(target: string, code: string, userId?: string) {
    const bad = () => new UnauthorizedException('Invalid or expired code');
    const otp = await this.prisma.otpCode.findFirst({
      where: { target, consumed: false, expiresAt: { gt: new Date() }, ...(userId && { userId }) }, orderBy: { createdAt: 'desc' },
    });
    if (!otp) throw bad();
    const tried = await this.prisma.otpCode.updateMany({ where: { id: otp.id, attempts: { lt: OTP_MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
    if (!tried.count || otp.codeHash !== this.crypto.hmac(`${target}:${code}`)) throw bad();
    const used = await this.prisma.otpCode.updateMany({ where: { id: otp.id, consumed: false }, data: { consumed: true } });
    if (!used.count) throw bad();
  }

  private mailCode(to: string, locale: string, code: string) {
    return locale === 'ar'
      ? this.mail.send(to, `رمز التحقق: ${code}`, `رمز التحقق الخاص بك في Rentee هو ${code}\nصالح لمدة 5 دقائق. لا تشاركه مع أحد.\nإذا لم تطلبه فتجاهل هذه الرسالة.`)
      : this.mail.send(to, `Your code: ${code}`, `Your Rentee verification code is ${code}\nIt is valid for 5 minutes. Do not share it with anyone.\nIf you did not ask for it, ignore this email.`);
  }

  async requestOtp(phoneRaw: string) {
    const phone = normalizePhone(phoneRaw);
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    return this.issueCode(phone, user?.id, (code) => this.sms.send(phone, `Your Rentee verification code is ${code}`));
  }

  async verifyOtp(phoneRaw: string, code: string, meta: ClientMeta) {
    const phone = normalizePhone(phoneRaw);
    await this.consumeCode(phone, code);
    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (!existing) throw new BadRequestException('No account with this phone number; register first');
    this.assertNotBlocked(existing);
    const user = await this.prisma.user.update({
      where: { id: existing.id },
      data: { phoneVerified: true, status: existing.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : existing.status },
    });
    return { user: toPublicUser(user), ...(await this.issueTokens(user, meta)) };
  }

  /** Signed-in user confirms the email on their own account. */
  async requestEmailVerification(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!u.email) throw new BadRequestException('Add your email address first');
    if (u.emailVerified) throw new ConflictException('This email is already verified');
    const email = u.email;
    return this.issueCode(email, u.id, (code) => this.mailCode(email, u.locale, code));
  }

  async verifyEmail(userId: string, code: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!u.email) throw new BadRequestException('Add your email address first');
    await this.consumeCode(u.email, code, u.id);
    // Matching on the email too: the code proves this address, not one set in the meantime.
    const r = await this.prisma.user.updateMany({ where: { id: u.id, email: u.email }, data: { emailVerified: true, ...(u.status === 'PENDING_VERIFICATION' && { status: 'ACTIVE' }) } });
    if (!r.count) throw new ConflictException('Your email changed; request a new code');
    return { verified: true };
  }

  /**
   * Log in with an emailed code. Only for emails their owner already verified from inside the account: otherwise someone
   * could register another person's address and share the account once that person logs in. Unknown and unverified emails get the same answer.
   */
  async requestLoginCode(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    const u = await this.prisma.user.findUnique({ where: { email } });
    if (!u?.emailVerified || u.status === 'BLOCKED') throw new BadRequestException({ code: 'EMAIL_NOT_VERIFIED', message: 'No verified account uses this email. Log in with your password, then verify your email from your profile or store page.' });
    return this.issueCode(email, u.id, (code) => this.mailCode(email, u.locale, code));
  }

  async loginWithCode(emailRaw: string, code: string, meta: ClientMeta) {
    const email = emailRaw.trim().toLowerCase();
    await this.consumeCode(email, code);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.emailVerified) throw new UnauthorizedException('Invalid or expired code');
    this.assertNotBlocked(user);
    return { user: toPublicUser(user), ...(await this.issueTokens(user, meta)) };
  }

  // ───────── passwords ─────────

  /** Works for unverified emails too: receiving the code proves the inbox, and the reset ends every older session. */
  async requestPasswordReset(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    const u = await this.prisma.user.findUnique({ where: { email } });
    if (!u || u.status === 'BLOCKED') throw new BadRequestException('No active account uses this email'); // sign-up already tells which emails are taken
    return this.issueCode(email, u.id, (code) => this.mailCode(email, u.locale, code));
  }

  async resetPassword(emailRaw: string, code: string, password: string, meta: ClientMeta) {
    const email = emailRaw.trim().toLowerCase();
    await this.consumeCode(email, code);
    const u = await this.prisma.user.findUnique({ where: { email } });
    if (!u) throw new UnauthorizedException('Invalid or expired code');
    this.assertNotBlocked(u);
    const user = await this.setPassword(u.id, password, { emailVerified: true, ...(u.status === 'PENDING_VERIFICATION' && { status: 'ACTIVE' as const }) });
    return { user: toPublicUser(user), ...(await this.issueTokens(user, meta)) };
  }

  async changePassword(userId: string, current: string, password: string, meta: ClientMeta) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!u.passwordHash || !(await bcrypt.compare(current, u.passwordHash))) throw new BadRequestException('The current password is wrong');
    return this.issueTokens(await this.setPassword(userId, password), meta);
  }

  /** Saves the password and revokes every session. */
  async setPassword(userId: string, password: string, extra: Prisma.UserUpdateInput = {}): Promise<User> {
    const passwordHash = await bcrypt.hash(password, 12);
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { ...extra, passwordHash } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return user;
  }

  /** Rotating refresh tokens. Re-use of a revoked token = theft signal → revoke every session of that user. */
  async refresh(token: string, meta: ClientMeta) {
    let payload: { sub: string };
    try {
      payload = await this.jwt.verifyAsync(token, { secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }) });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: FieldCryptoService.sha256(token) } });
    if (!row || row.userId !== payload.sub || row.expiresAt < new Date()) throw new UnauthorizedException('Invalid refresh token');
    if (row.revokedAt) {
      await this.prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Refresh token re-use detected');
    }
    const user = await this.prisma.user.findUnique({ where: { id: row.userId } });
    if (!user) throw new UnauthorizedException('Invalid refresh token');
    this.assertNotBlocked(user);
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(user, meta);
  }

  async logout(token: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: FieldCryptoService.sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  private assertNotBlocked(u: User) {
    if (u.status === 'BLOCKED') throw new ForbiddenException('Account is blocked');
  }

  private async issueTokens(user: User, meta: ClientMeta): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, role: user.role },
      { secret: this.config.get('JWT_SECRET', { infer: true }), expiresIn: this.config.get('JWT_ACCESS_TTL', { infer: true }) },
    );
    const ttl = this.config.get('JWT_REFRESH_TTL', { infer: true });
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, jti: randomUUID() },
      { secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }), expiresIn: ttl },
    );
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: FieldCryptoService.sha256(refreshToken),
        expiresAt: new Date(Date.now() + durationToMs(ttl)),
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 250),
      },
    });
    return { accessToken, refreshToken };
  }
}
