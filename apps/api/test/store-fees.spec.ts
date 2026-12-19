import { payDeadline } from '../src/common/store-fees';

const rules = { graceDays: 3, limitFils: 5_000 };
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

describe('payDeadline', () => {
  it('never sets a deadline under the limit, however old the debt is', () => {
    expect(payDeadline([{ fils: 4_999, at: day(1) }], 4_999, rules)).toBeNull();
    expect(payDeadline([], 0, rules)).toBeNull();
  });
  it('gives 3 days from the fee that brings the debt to the limit', () => {
    expect(payDeadline([{ fils: 5_000, at: day(10) }], 5_000, rules)).toEqual(day(13));
    expect(payDeadline([{ fils: 3_000, at: day(20) }, { fils: 3_000, at: day(1) }], 6_000, rules)).toEqual(day(23));
  });
  it('payments settle the oldest fees first', () => {
    // 6 + 6 charged, 6 paid: only the newer fee is still open
    expect(payDeadline([{ fils: 6_000, at: day(20) }, { fils: 6_000, at: day(1) }], 6_000, rules)).toEqual(day(23));
  });
  it('treats debt older than the listed fees as overdue', () => {
    expect(payDeadline([{ fils: 1_000, at: day(20) }], 9_000, rules)!.getTime()).toBeLessThan(day(1).getTime());
  });
});
