import { Injectable, NotFoundException } from '@nestjs/common';
import type { CustomerProfileInput } from '@rentgo/shared';
import { FieldCryptoService } from '../../common/crypto/field-crypto.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toPublicUser } from '../auth/auth.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly crypto: FieldCryptoService) {}

  async me(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, include: { customerProfile: true } });
    if (!u) throw new NotFoundException();
    const { customerProfile: p, ...user } = u;
    return {
      ...toPublicUser(user),
      profile: p && {
        nationalIdMasked: p.nationalIdEnc ? FieldCryptoService.mask(this.crypto.decrypt(p.nationalIdEnc)) : null,
        licenseNumberMasked: p.licenseNumberEnc ? FieldCryptoService.mask(this.crypto.decrypt(p.licenseNumberEnc)) : null,
        licenseExpiry: p.licenseExpiry,
        nationality: p.nationality,
        dateOfBirth: p.dateOfBirth,
        verified: p.verified,
      },
    };
  }

  async updateBasics(userId: string, data: { fullName?: string; locale?: 'en' | 'ar' }) {
    const u = await this.prisma.user.update({ where: { id: userId }, data });
    return toPublicUser(u);
  }

  /** Stores ID/license encrypted at rest. Re-saving resets verification. */
  async upsertProfile(userId: string, input: CustomerProfileInput) {
    const data = {
      nationalIdEnc: this.crypto.encrypt(input.nationalId),
      licenseNumberEnc: this.crypto.encrypt(input.licenseNumber),
      licenseExpiry: input.licenseExpiry,
      nationality: input.nationality,
      dateOfBirth: input.dateOfBirth,
      verified: false,
      verifiedAt: null,
    };
    await this.prisma.customerProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return this.me(userId);
  }
}
