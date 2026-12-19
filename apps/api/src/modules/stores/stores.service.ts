import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Store } from '@prisma/client';
import { randomUUID } from 'crypto';
import type { CreateStoreInput, DeliverySettingsInput, UpdateStoreInput } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { requireFile } from '../../common/storage/file-type';
import { StorageService } from '../../common/storage/storage.service';
import { feeRules, hiddenStoreIds } from '../../common/store-fees';

const DOC_TTL = 300; // private documents: 5-minute links

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly config: ConfigService) {}

  /** Returns the owner's store id or throws. Used by every owner-scoped module. */
  async requireStoreId(userId: string): Promise<string> {
    const s = await this.prisma.store.findFirst({ where: { ownerId: userId }, select: { id: true } });
    if (!s) throw new NotFoundException('Create your store first');
    return s.id;
  }

  async create(ownerId: string, dto: CreateStoreInput) {
    if (await this.prisma.store.findFirst({ where: { ownerId }, select: { id: true } })) {
      throw new ConflictException('You already have a store');
    }
    const store = await this.prisma.store.create({
      data: { ...this.toData(dto), ownerId, delivery: { create: {} } } as Prisma.StoreUncheckedCreateInput,
    });
    return this.mine(store.ownerId);
  }

  async mine(ownerId: string) {
    const s = await this.prisma.store.findFirst({ where: { ownerId }, include: { documents: true, delivery: true } });
    if (!s) throw new NotFoundException('Create your store first');
    return {
      ...s,
      logoUrl: s.logoKey ? await this.storage.signedUrl(s.logoKey) : null,
      documents: await Promise.all(s.documents.map(async (d) => ({ id: d.id, type: d.type, createdAt: d.createdAt, url: await this.storage.signedUrl(d.fileKey, DOC_TTL) }))),
    };
  }

  async update(ownerId: string, dto: UpdateStoreInput) {
    const id = await this.requireStoreId(ownerId);
    await this.prisma.store.update({ where: { id }, data: this.toData(dto) });
    return this.mine(ownerId);
  }

  async setLogo(ownerId: string, file: Express.Multer.File | undefined) {
    const id = await this.requireStoreId(ownerId);
    const f = requireFile(file, 'image');
    const key = `stores/${id}/logo-${randomUUID()}.${f.ext}`;
    await this.storage.put(key, f.buffer, f.mime);
    const old = await this.prisma.store.findUnique({ where: { id }, select: { logoKey: true } });
    await this.prisma.store.update({ where: { id }, data: { logoKey: key } });
    if (old?.logoKey) await this.storage.delete(old.logoKey);
    return this.mine(ownerId);
  }

  async addDocument(ownerId: string, type: string, file: Express.Multer.File | undefined) {
    const valid = ['COMMERCIAL_REGISTRATION', 'TRADE_LICENSE', 'OWNER_ID', 'OTHER'];
    if (!valid.includes(type)) throw new BadRequestException(`type must be one of ${valid.join(', ')}`);
    const id = await this.requireStoreId(ownerId);
    const f = requireFile(file, 'image-or-pdf');
    const key = `stores/${id}/docs/${randomUUID()}.${f.ext}`;
    await this.storage.put(key, f.buffer, f.mime);
    await this.prisma.storeDocument.create({ data: { storeId: id, type: type as never, fileKey: key } });
    return this.mine(ownerId);
  }

  async removeDocument(ownerId: string, docId: string) {
    const id = await this.requireStoreId(ownerId);
    const d = await this.prisma.storeDocument.findFirst({ where: { id: docId, storeId: id } });
    if (!d) throw new NotFoundException();
    await this.prisma.storeDocument.delete({ where: { id: d.id } });
    await this.storage.delete(d.fileKey);
    return this.mine(ownerId);
  }

  /** Public view: approved stores only, no registration number, documents or contract internals. */
  async publicGet(id: string) {
    const s = await this.prisma.store.findFirst({ where: { id, status: 'APPROVED' }, include: { delivery: true } });
    if (!s || (await hiddenStoreIds(this.prisma, feeRules(this.config))).includes(id)) throw new NotFoundException();
    return this.toPublic(s, s.delivery);
  }

  async toPublic(s: Store, delivery: { enabled: boolean; feeType: string; fixedFee: Prisma.Decimal | null; perKmFee: Prisma.Decimal | null; maxRadiusKm: number | null } | null) {
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      logoUrl: s.logoKey ? await this.storage.signedUrl(s.logoKey) : null,
      phone: s.phone,
      city: s.city,
      address: s.address,
      lat: s.lat,
      lng: s.lng,
      workingHours: s.workingHours,
      ratingAvg: s.ratingAvg,
      ratingCount: s.ratingCount,
      taxEnabled: s.taxEnabled,
      taxPercent: s.taxPercent,
      allowCashOnPickup: s.allowCashOnPickup,
      delivery: delivery && { enabled: delivery.enabled, feeType: delivery.feeType, fixedFee: delivery.fixedFee, perKmFee: delivery.perKmFee, maxRadiusKm: delivery.maxRadiusKm },
    };
  }

  private toData(dto: UpdateStoreInput) {
    const { workingHours, cancellationPolicy, ...rest } = dto;
    return {
      ...rest,
      ...(workingHours !== undefined && { workingHours: workingHours as Prisma.InputJsonValue }),
      ...(cancellationPolicy !== undefined && { cancellationPolicy: cancellationPolicy as Prisma.InputJsonValue }),
    };
  }

  async setDelivery(ownerId: string, d: DeliverySettingsInput) {
    const storeId = await this.requireStoreId(ownerId);
    const data = {
      enabled: d.enabled, feeType: d.feeType,
      fixedFee: d.feeType === 'FIXED' ? d.fixedFee! : null, perKmFee: d.feeType === 'PER_KM' ? d.perKmFee! : null, maxRadiusKm: d.maxRadiusKm ?? null,
    };
    await this.prisma.deliveryOption.upsert({ where: { storeId }, create: { storeId, ...data }, update: data });
    return this.mine(ownerId);
  }

  /** Store's own contract as a PDF (contract source STORE_PDF). Customers still get the platform addendum. */
  async setContractPdf(ownerId: string, file: Express.Multer.File | undefined) {
    const id = await this.requireStoreId(ownerId);
    if (!file?.buffer?.length || file.buffer.subarray(0, 5).toString() !== '%PDF-') throw new BadRequestException('A PDF file is required');
    const key = `stores/${id}/contract-${randomUUID()}.pdf`;
    await this.storage.put(key, file.buffer, 'application/pdf');
    const old = await this.prisma.store.findUnique({ where: { id }, select: { contractPdfKey: true } });
    await this.prisma.store.update({ where: { id }, data: { contractPdfKey: key, contractSource: 'STORE_PDF' } });
    if (old?.contractPdfKey) await this.storage.delete(old.contractPdfKey);
    return this.mine(ownerId);
  }
}
