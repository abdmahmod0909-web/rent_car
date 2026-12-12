import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomInt, randomUUID } from 'crypto';
import type { LoginInput, RegisterInput } from '@rentgo/shared';
import { durationToMs, Env } from '../../common/config/env';
import { FieldCryptoService } from '../../common/crypto/field-crypto.service';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly sms: SmsService,
    private readonly crypto: FieldCryptoService,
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
    if (phone) await this.requestOtp(phone);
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

  async requestOtp(phoneRaw: string) {
    const phone = normalizePhone(phoneRaw);
    // Cool-down: one code per 60s per number.
    const recent = await this.prisma.otpCode.findFirst({
      where: { target: phone, createdAt: { gt: new Date(Date.now() - 60_000) } },
    });
    if (recent) throw new BadRequestException('Please wait before requesting another code');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const user = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    await this.prisma.otpCode.create({
      data: { target: phone, userId: user?.id, codeHash: this.crypto.hmac(`${phone}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
    });
    await this.sms.send(phone, `Your RentGo verification code is ${code}`);
    return { sent: true };
  }

  async verifyOtp(phoneRaw: string, code: string, meta: ClientMeta) {
    const phone = normalizePhone(phoneRaw);
    const otp = await this.prisma.otpCode.findFirst({
      where: { target: phone, consumed: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw new UnauthorizedException('Invalid or expired code');
    if (otp.codeHash !== this.crypto.hmac(`${phone}:${code}`)) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new UnauthorizedException('Invalid or expired code');
    }
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumed: true } });

    const existing = await this.prisma.user.findUnique({ where: { phone } });
    if (!existing) throw new BadRequestException('No account with this phone number; register first');
    this.assertNotBlocked(existing);
    const user = await this.prisma.user.update({
      where: { id: existing.id },
      data: { phoneVerified: true, status: existing.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : existing.status },
    });
    return { user: toPublicUser(user), ...(await this.issueTokens(user, meta)) };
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
