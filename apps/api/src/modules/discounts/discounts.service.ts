import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Discount, Prisma } from '@prisma/client';
import { toFils, type CreateDiscountInput, type DiscountInput, type UpdateDiscountInput } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StoresService } from '../stores/stores.service';

/** DB row → engine input. PERCENTAGE stays a percent; FIXED becomes fils. */
export function toDiscountInput(d: Discount): DiscountInput {
  return {
    id: d.id, name: d.name, type: d.type, value: d.type === 'FIXED' ? toFils(d.value.toString()) : Number(d.value),
    startsAt: d.startsAt, endsAt: d.endsAt, minDays: d.minDays, appliesTo: d.appliesTo, active: d.active,
    promoCode: d.promoCode, stackable: d.stackable,
  };
}

const withCars = { cars: { select: { carId: true } } } satisfies Prisma.DiscountInclude;

@Injectable()
export class DiscountsService {
  constructor(private readonly prisma: PrismaService, private readonly stores: StoresService) {}

  async create(ownerId: string, dto: CreateDiscountInput) {
    const storeId = await this.stores.requireStoreId(ownerId);
    await this.assertOwnCars(storeId, dto.carIds);
    const { carIds, promoCode, ...rest } = dto;
    try {
      const d = await this.prisma.discount.create({
        data: { ...rest, storeId, promoCode: promoCode?.toUpperCase() ?? null, cars: { create: [...new Set(carIds)].map((carId) => ({ carId })) } },
        include: withCars,
      });
      return this.out(d);
    } catch (e) {
      this.rethrowDuplicate(e);
    }
  }

  async list(ownerId: string) {
    const storeId = await this.stores.requireStoreId(ownerId);
    const rows = await this.prisma.discount.findMany({ where: { storeId }, include: withCars, orderBy: { createdAt: 'desc' } });
    return rows.map((d) => this.out(d));
  }

  async update(ownerId: string, id: string, dto: UpdateDiscountInput) {
    const cur = await this.own(ownerId, id);
    // Validate the merged result: e.g. lowering startsAt past endsAt, or switching to PERCENTAGE with value > 100.
    const type = dto.type ?? cur.type;
    const value = dto.value ?? Number(cur.value);
    if (type === 'PERCENTAGE' && value > 100) throw new BadRequestException('Percentage cannot exceed 100');
    if ((dto.endsAt ?? cur.endsAt) <= (dto.startsAt ?? cur.startsAt)) throw new BadRequestException('endsAt must be after startsAt');
    const { promoCode, ...rest } = dto;
    try {
      const d = await this.prisma.discount.update({
        where: { id },
        data: { ...rest, ...(promoCode !== undefined && { promoCode: promoCode?.toUpperCase() ?? null }) },
        include: withCars,
      });
      return this.out(d);
    } catch (e) {
      this.rethrowDuplicate(e);
    }
  }

  async remove(ownerId: string, id: string) {
    await this.own(ownerId, id);
    await this.prisma.discount.delete({ where: { id } });
    return { ok: true };
  }

  /** Replace the set of discounts linked to a car. */
  async setCarDiscounts(ownerId: string, carId: string, discountIds: string[]) {
    const storeId = await this.stores.requireStoreId(ownerId);
    const car = await this.prisma.car.findFirst({ where: { id: carId, storeId, deletedAt: null }, select: { id: true } });
    if (!car) throw new NotFoundException('Car not found');
    const ids = [...new Set(discountIds)];
    if (ids.length && (await this.prisma.discount.count({ where: { id: { in: ids }, storeId } })) !== ids.length) {
      throw new BadRequestException('Unknown discount');
    }
    await this.prisma.$transaction([
      this.prisma.carDiscount.deleteMany({ where: { carId } }),
      this.prisma.carDiscount.createMany({ data: ids.map((discountId) => ({ carId, discountId })) }),
    ]);
    return this.list(ownerId);
  }

  private async own(ownerId: string, id: string) {
    const storeId = await this.stores.requireStoreId(ownerId);
    const d = await this.prisma.discount.findFirst({ where: { id, storeId } });
    if (!d) throw new NotFoundException('Discount not found');
    return d;
  }

  private async assertOwnCars(storeId: string, carIds: string[]) {
    const ids = [...new Set(carIds)];
    if (ids.length && (await this.prisma.car.count({ where: { id: { in: ids }, storeId, deletedAt: null } })) !== ids.length) {
      throw new BadRequestException('Unknown car');
    }
  }

  private out(d: Discount & { cars: { carId: string }[] }) {
    const { cars, ...rest } = d;
    return { ...rest, carIds: cars.map((c) => c.carId) };
  }

  private rethrowDuplicate(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('This promo code is already used in your store');
    throw e;
  }
}
