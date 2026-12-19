import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { toFils } from '@rentgo/shared';

/**
 * Platform fees a store owes. Customers pay the store directly, so each accepted booking adds the platform fee to the
 * store's debt. Cars are hidden from customers while at least `limitFils` of that debt is older than `graceDays`:
 * small debts never hide a store, and a new fee always gets the full grace period. Payments settle the oldest fees first.
 */
export interface FeeRules { graceDays: number; limitFils: number }
export interface FeeItem { fils: number; at: Date }

const DAY = 86_400_000;

export const feeRules = (c: ConfigService<any, any>): FeeRules => ({
  graceDays: Number(c.get('STORE_FEE_GRACE_DAYS')), limitFils: Math.round(Number(c.get('STORE_FEE_LIMIT')) * 1000),
});

/** False (default): no payment in the app, customers pay the store directly. */
export const onlinePayments = (c: ConfigService<any, any>): boolean => String(c.get('ONLINE_PAYMENTS')) === 'true';

const feeWhere = { type: 'STORE_FEE_DEBT', amount: { lt: 0 }, booking: { status: { notIn: ['CANCELLED', 'REJECTED'] } } } satisfies Prisma.LedgerEntryWhereInput;

/** When the store must have paid to stay visible, or null while the debt is under the limit. `fees` is newest first. */
export function payDeadline(fees: FeeItem[], owedFils: number, rules: FeeRules): Date | null {
  if (owedFils < rules.limitFils) return null;
  const unpaid: FeeItem[] = [];
  let left = owedFils;
  for (const f of fees) {
    if (left <= 0) break;
    const fils = Math.min(f.fils, left);
    unpaid.unshift({ fils, at: f.at });
    left -= fils;
  }
  let sum = left; // debt older than the fees we were given
  if (sum >= rules.limitFils) return new Date(0);
  for (const f of unpaid) {
    sum += f.fils;
    if (sum >= rules.limitFils) return new Date(f.at.getTime() + rules.graceDays * DAY);
  }
  return null;
}

export async function feeStatus(db: Prisma.TransactionClient, rules: FeeRules, storeId: string) {
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { platformDebt: true } });
  const owed = toFils(store.platformDebt.toString());
  const rows = owed > 0 ? await db.ledgerEntry.findMany({ where: { ...feeWhere, storeId }, orderBy: { createdAt: 'desc' }, take: 200, select: { amount: true, createdAt: true } }) : [];
  const deadline = payDeadline(rows.map((r) => ({ fils: -toFils(r.amount.toString()), at: r.createdAt })), owed, rules);
  return { owed: owed / 1000, limit: rules.limitFils / 1000, graceDays: rules.graceDays, payBy: deadline, hidden: !!deadline && deadline.getTime() <= Date.now() };
}

/** Stores whose cars customers must not see or book right now. Only stores with real debt are looked at, so this stays cheap. */
export async function hiddenStoreIds(db: Prisma.TransactionClient, rules: FeeRules): Promise<string[]> {
  const debtors = await db.store.findMany({ where: { platformDebt: { gte: rules.limitFils / 1000 } }, select: { id: true, platformDebt: true } });
  if (!debtors.length) return [];
  const recent = await db.ledgerEntry.groupBy({
    by: ['storeId'], _sum: { amount: true },
    where: { ...feeWhere, storeId: { in: debtors.map((s) => s.id) }, createdAt: { gt: new Date(Date.now() - rules.graceDays * DAY) } },
  });
  const inGrace = new Map(recent.map((r) => [r.storeId, -toFils(r._sum.amount?.toString() ?? '0')]));
  return debtors.filter((s) => toFils(s.platformDebt.toString()) - (inGrace.get(s.id) ?? 0) >= rules.limitFils).map((s) => s.id);
}
