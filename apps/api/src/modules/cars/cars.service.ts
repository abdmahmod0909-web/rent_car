import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { BLOCKING_BOOKING_STATUSES, discountedUnitPrice, toFils, type CarInput, type CarSearchInput, type UpdateCarInput } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { requireFile } from '../../common/storage/file-type';
import { StorageService } from '../../common/storage/storage.service';
import { feeRules, hiddenStoreIds } from '../../common/store-fees';
import { StoresService } from '../stores/stores.service';
import { toDiscountInput } from '../discounts/discounts.service';

const MAX_IMAGES = 12;
const dec = (n: number | null | undefined) => (n == null ? null : new Prisma.Decimal(n).toDecimalPlaces(3));

const carInclude = {
  pricing: true,
  images: { orderBy: { position: 'asc' } },
  allowedAreas: { select: { areaId: true } },
  discounts: { include: { discount: true } },
} satisfies Prisma.CarInclude;
type CarFull = Prisma.CarGetPayload<{ include: typeof carInclude }>;

@Injectable()
export class CarsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly stores: StoresService,
    private readonly config: ConfigService,
  ) {}

  // ───────── owner ─────────

  async create(ownerId: string, dto: CarInput) {
    const storeId = await this.stores.requireStoreId(ownerId);
    await this.assertAreas(dto.allowedAreaIds);
    try {
      const car = await this.prisma.car.create({
        data: {
          storeId,
          brand: dto.brand, model: dto.model, year: dto.year, color: dto.color, plateNumber: dto.plateNumber.trim().toUpperCase(),
          transmission: dto.transmission, fuelType: dto.fuelType, seats: dto.seats, category: dto.category,
          mileagePolicy: dto.mileagePolicy, dailyKmLimit: dto.dailyKmLimit, extraKmFee: dec(dto.extraKmFee),
          insuranceInfo: dto.insuranceInfo, features: dto.features, depositAmount: dec(dto.depositAmount),
          deliveryAllowed: dto.deliveryAllowed, status: dto.status,
          pricing: { create: { pricePerDay: dec(dto.pricing.perDay)!, pricePerWeek: dec(dto.pricing.perWeek), pricePerMonth: dec(dto.pricing.perMonth) } },
          allowedAreas: { create: dto.allowedAreaIds.map((areaId) => ({ areaId })) },
        },
      });
      return this.mineOne(ownerId, car.id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A car with this plate number already exists in your store');
      throw e;
    }
  }

  async mine(ownerId: string) {
    const storeId = await this.stores.requireStoreId(ownerId);
    const cars = await this.prisma.car.findMany({ where: { storeId, deletedAt: null }, include: carInclude, orderBy: { createdAt: 'desc' } });
    return Promise.all(cars.map((c) => this.serialize(c, true)));
  }

  async mineOne(ownerId: string, carId: string) {
    return this.serialize(await this.ownCar(ownerId, carId), true);
  }

  async update(ownerId: string, carId: string, dto: UpdateCarInput) {
    await this.ownCar(ownerId, carId);
    if (dto.allowedAreaIds) await this.assertAreas(dto.allowedAreaIds);
    const { pricing, allowedAreaIds, plateNumber, extraKmFee, depositAmount, ...rest } = dto;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.car.update({
          where: { id: carId },
          data: {
            ...rest,
            ...(plateNumber !== undefined && { plateNumber: plateNumber.trim().toUpperCase() }),
            ...(extraKmFee !== undefined && { extraKmFee: dec(extraKmFee) }),
            ...(depositAmount !== undefined && { depositAmount: dec(depositAmount) }),
          },
        });
        if (pricing) {
          const p = { pricePerDay: dec(pricing.perDay)!, pricePerWeek: dec(pricing.perWeek), pricePerMonth: dec(pricing.perMonth) };
          await tx.carPricing.upsert({ where: { carId }, create: { carId, ...p }, update: p });
        }
        if (allowedAreaIds) {
          await tx.carAllowedArea.deleteMany({ where: { carId } });
          await tx.carAllowedArea.createMany({ data: allowedAreaIds.map((areaId) => ({ carId, areaId })) });
        }
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A car with this plate number already exists in your store');
      throw e;
    }
    return this.mineOne(ownerId, carId);
  }

  /** Soft delete. Refused while the car has live or future bookings. */
  async remove(ownerId: string, carId: string) {
    await this.ownCar(ownerId, carId);
    const open = await this.prisma.booking.count({
      where: { carId, status: { in: BLOCKING_BOOKING_STATUSES }, endAt: { gt: new Date() } },
    });
    if (open > 0) throw new ConflictException('Car has active or upcoming bookings');
    await this.prisma.car.update({ where: { id: carId }, data: { deletedAt: new Date(), status: 'MAINTENANCE' } });
    return { ok: true };
  }

  async addImage(ownerId: string, carId: string, file: Express.Multer.File | undefined) {
    await this.ownCar(ownerId, carId);
    const count = await this.prisma.carImage.count({ where: { carId } });
    if (count >= MAX_IMAGES) throw new BadRequestException(`Maximum ${MAX_IMAGES} images per car`);
    const f = requireFile(file, 'image');
    const key = `cars/${carId}/${randomUUID()}.${f.ext}`;
    await this.storage.put(key, f.buffer, f.mime);
    await this.prisma.carImage.create({ data: { carId, fileKey: key, position: count } });
    return this.mineOne(ownerId, carId);
  }

  async removeImage(ownerId: string, carId: string, imageId: string) {
    await this.ownCar(ownerId, carId);
    const img = await this.prisma.carImage.findFirst({ where: { id: imageId, carId } });
    if (!img) throw new NotFoundException();
    await this.prisma.carImage.delete({ where: { id: img.id } });
    await this.storage.delete(img.fileKey);
    return this.mineOne(ownerId, carId);
  }

  async reorderImages(ownerId: string, carId: string, ids: string[]) {
    await this.ownCar(ownerId, carId);
    const existing = await this.prisma.carImage.findMany({ where: { carId }, select: { id: true } });
    if (ids.length !== existing.length || !ids.every((i) => existing.some((e) => e.id === i))) {
      throw new BadRequestException('ids must list every image of this car exactly once');
    }
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.carImage.update({ where: { id }, data: { position } })));
    return this.mineOne(ownerId, carId);
  }

  // availability calendar (manual blocks; bookings are blocked separately)
  async listBlocked(ownerId: string, carId: string) {
    await this.ownCar(ownerId, carId);
    return this.prisma.carBlockedDate.findMany({ where: { carId, to: { gte: new Date() } }, orderBy: { from: 'asc' } });
  }

  async addBlocked(ownerId: string, carId: string, d: { from: Date; to: Date; reason?: string }) {
    await this.ownCar(ownerId, carId);
    return this.prisma.carBlockedDate.create({ data: { carId, from: d.from, to: d.to, reason: d.reason } });
  }

  async removeBlocked(ownerId: string, carId: string, blockId: string) {
    await this.ownCar(ownerId, carId);
    const r = await this.prisma.carBlockedDate.deleteMany({ where: { id: blockId, carId } });
    if (!r.count) throw new NotFoundException();
    return { ok: true };
  }

  // ───────── public ─────────

  async publicGet(carId: string) {
    const hidden = await hiddenStoreIds(this.prisma, feeRules(this.config));
    const car = await this.prisma.car.findFirst({
      where: { id: carId, deletedAt: null, store: { status: 'APPROVED', id: { notIn: hidden } } },
      include: { ...carInclude, store: { include: { delivery: true } } },
    });
    if (!car) throw new NotFoundException();
    const { store, ...c } = car;
    return { ...(await this.serialize(c, false)), store: await this.stores.toPublic(store, store.delivery) };
  }

  /** Availability: excludes cars with an overlapping reserving booking or manual block. */
  async search(q: CarSearchInput) {
    const hidden = await hiddenStoreIds(this.prisma, feeRules(this.config));
    const overlap = q.from && q.to ? { startAt: { lt: q.to }, endAt: { gt: q.from } } : null;
    const where: Prisma.CarWhereInput = {
      deletedAt: null,
      status: { not: 'MAINTENANCE' },
      store: {
        status: 'APPROVED',
        id: { notIn: hidden }, // unpaid platform fees
        ...(q.city && { city: q.city }),
        ...(q.delivery && { delivery: { is: { enabled: true } } }),
      },
      ...(q.brand && { brand: { contains: q.brand, mode: 'insensitive' } }),
      ...(q.category && { category: q.category }),
      ...(q.transmission && { transmission: q.transmission }),
      ...(q.fuelType && { fuelType: q.fuelType }),
      ...(q.seats && { seats: { gte: q.seats } }),
      ...(q.delivery && { deliveryAllowed: true }),
      ...((q.minPrice != null || q.maxPrice != null) && {
        pricing: { is: { pricePerDay: { ...(q.minPrice != null && { gte: q.minPrice }), ...(q.maxPrice != null && { lte: q.maxPrice }) } } },
      }),
      ...(overlap && {
        bookings: { none: { status: { in: BLOCKING_BOOKING_STATUSES }, ...overlap } },
        blockedDates: { none: { from: { lt: q.to }, to: { gt: q.from } } },
      }),
    };
    const orderBy: Prisma.CarOrderByWithRelationInput =
      q.sort === 'price_asc' ? { pricing: { pricePerDay: 'asc' } } : q.sort === 'price_desc' ? { pricing: { pricePerDay: 'desc' } } : { createdAt: 'desc' };

    const [total, rows] = await Promise.all([
      this.prisma.car.count({ where }),
      this.prisma.car.findMany({
        where, orderBy, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: { ...carInclude, store: { select: { id: true, name: true, city: true, ratingAvg: true, ratingCount: true, logoKey: true, lat: true, lng: true } } },
      }),
    ]);
    const items = await Promise.all(
      rows.map(async ({ store, ...c }) => ({
        ...(await this.serialize(c, false)),
        store: { id: store.id, name: store.name, city: store.city, ratingAvg: store.ratingAvg, ratingCount: store.ratingCount, lat: store.lat, lng: store.lng, logoUrl: store.logoKey ? await this.storage.signedUrl(store.logoKey) : null },
      })),
    );
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  // ───────── helpers ─────────

  private async ownCar(ownerId: string, carId: string): Promise<CarFull> {
    const storeId = await this.stores.requireStoreId(ownerId);
    const car = await this.prisma.car.findFirst({ where: { id: carId, storeId, deletedAt: null }, include: carInclude });
    if (!car) throw new NotFoundException('Car not found'); // 404 (not 403) so other stores' ids are not revealed
    return car;
  }

  private async assertAreas(ids: string[]) {
    if (!ids.length) return;
    const n = await this.prisma.allowedArea.count({ where: { id: { in: ids }, active: true } });
    if (n !== new Set(ids).size) throw new BadRequestException('Unknown or inactive allowed area');
  }

  /** `owner` includes plate number; the public view hides it until a booking exists. */
  private async serialize(c: CarFull, owner: boolean) {
    const { images, allowedAreas, discounts, ...rest } = c;
    const { plateNumber, ...publicRest } = rest;
    const now = new Date();
    // Public view: only currently running discounts WITHOUT a promo code. Owner view: everything linked.
    const inputs = discounts.map((cd) => toDiscountInput(cd.discount));
    const shown = owner ? inputs : inputs.filter((d) => d.active && !d.promoCode && d.startsAt <= now && d.endsAt >= now);
    const unit = (u: 'DAY' | 'WEEK' | 'MONTH', price: { toString(): string } | null | undefined) =>
      price ? discountedUnitPrice(u, toFils(price.toString()), inputs, now) / 1000 : null;
    return {
      ...(owner ? rest : publicRest),
      discounts: shown.map((d) => ({ id: d.id, name: d.name, type: d.type, value: d.type === 'FIXED' ? d.value / 1000 : d.value, appliesTo: d.appliesTo, minDays: d.minDays, endsAt: d.endsAt, stackable: d.stackable, ...(owner && { active: d.active, promoCode: d.promoCode, startsAt: d.startsAt }) })),
      /** Prices after the best public discount (JOD). Show `pricing.*` struck through when lower. */
      discountedPricing: { perDay: unit('DAY', c.pricing?.pricePerDay), perWeek: unit('WEEK', c.pricing?.pricePerWeek), perMonth: unit('MONTH', c.pricing?.pricePerMonth) },
      allowedAreaIds: allowedAreas.map((a) => a.areaId),
      images: await Promise.all(images.map(async (i) => ({ id: i.id, position: i.position, url: await this.storage.signedUrl(i.fileKey) }))),
    };
  }
}
