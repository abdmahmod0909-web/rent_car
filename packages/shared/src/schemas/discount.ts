import { z } from 'zod';

const base = z.object({
  name: z.string().min(2).max(80),
  type: z.enum(['PERCENTAGE', 'FIXED']),
  value: z.number().positive().max(1_000_000),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  minDays: z.number().int().min(1).max(365).default(1),
  appliesTo: z.enum(['ALL', 'DAY', 'WEEK', 'MONTH']).default('ALL'),
  active: z.boolean().default(true),
  promoCode: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/, 'Letters, digits, - and _ only').optional(),
  stackable: z.boolean().default(false),
});

type Checkable = { type?: 'PERCENTAGE' | 'FIXED'; value?: number; startsAt?: Date; endsAt?: Date };
const check = (v: Checkable, ctx: z.RefinementCtx) => {
  if (v.type === 'PERCENTAGE' && v.value !== undefined && v.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Percentage cannot exceed 100' });
  if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'endsAt must be after startsAt' });
};

/** carIds lets the store create a discount and link it to cars in one call (used by the inline "Create new discount" modal). */
export const createDiscountSchema = base.extend({ carIds: z.array(z.string()).default([]) }).superRefine(check);
export type CreateDiscountInput = z.infer<typeof createDiscountSchema>;

export const updateDiscountSchema = z
  .object({
    name: base.shape.name.optional(),
    type: base.shape.type.optional(),
    value: base.shape.value.optional(),
    startsAt: base.shape.startsAt.optional(),
    endsAt: base.shape.endsAt.optional(),
    minDays: base.shape.minDays.removeDefault().optional(),
    appliesTo: base.shape.appliesTo.removeDefault().optional(),
    active: base.shape.active.removeDefault().optional(),
    promoCode: base.shape.promoCode.nullable(),
    stackable: base.shape.stackable.removeDefault().optional(),
  })
  .superRefine(check);
export type UpdateDiscountInput = z.infer<typeof updateDiscountSchema>;

export const linkDiscountsSchema = z.object({ discountIds: z.array(z.string()).max(50) });
