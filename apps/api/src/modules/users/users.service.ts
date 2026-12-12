import { Injectable, NotFoundException } from '@nestjs/common';
import type { CustomerProfileInput } from '@rentgo/shared';
import { randomUUID } from 'crypto';
import { requireFile } from '../../common/storage/file-type';
import { StorageService } from '../../common/storage/storage.service';
import { FieldCryptoService } from '../../common/crypto/field-crypto.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { toPublicUser } from '../auth/auth.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly crypto: FieldCryptoService, private readonly storage: StorageService) {}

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
        hasIdDocument: !!p.idDocumentKey,
        hasLicenseDocument: !!p.licenseDocumentKey,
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

  /** kind: 'id' | 'license'. Private file: stored by key only, never returned as a public URL. Re-upload resets verification. */
  async uploadDocument(userId: string, kind: 'id' | 'license', file: Express.Multer.File | undefined) {
    const f = requireFile(file, 'image-or-pdf');
    const key = `users/${userId}/${kind}-${randomUUID()}.${f.ext}`;
    await this.storage.put(key, f.buffer, f.mime);
    const field = kind === 'id' ? 'idDocumentKey' : 'licenseDocumentKey';
    const existing = await this.prisma.customerProfile.findUnique({ where: { userId } });
    if (existing?.[field]) await this.storage.delete(existing[field]!);
    await this.prisma.customerProfile.upsert({
      where: { userId }, create: { userId, [field]: key }, update: { [field]: key, verified: false, verifiedAt: null },
    });
    return this.me(userId);
  }
}
