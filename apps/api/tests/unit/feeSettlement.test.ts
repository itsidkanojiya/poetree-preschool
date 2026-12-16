import { describe, expect, it } from 'vitest';
import { settleByHead, type SettleableLine } from '@poetree/shared';

const rupees = (n: number) => n * 100;

/**
 * Which fee a payment pays off first.
 *
 * A family rarely pays a whole invoice in one go, and the school wants to know
 * what the money that did arrive has covered — the bus before the tuition, if
 * that is the order the office put the fee heads in. Worked out from the
 * invoice's paid total rather than stored, so it can never disagree with it.
 */
describe('settling an invoice head by head', () => {
  /** Transport first, then tuition, as the office ordered them. */
  const lines: SettleableLine[] = [
    { feeHeadId: 'transport', amountInPaise: rupees(2_000), discountInPaise: 0 },
    { feeHeadId: 'tuition', amountInPaise: rupees(10_000), discountInPaise: 0 },
  ];

  it('pays the first head off before the second', () => {
    const settled = settleByHead(lines, rupees(3_000));

    expect(settled).toEqual([
      { feeHeadId: 'transport', netInPaise: rupees(2_000), paidInPaise: rupees(2_000) },
      { feeHeadId: 'tuition', netInPaise: rupees(10_000), paidInPaise: rupees(1_000) },
    ]);
  });

  it('leaves the later heads untouched when the money runs out', () => {
    const settled = settleByHead(lines, rupees(500));

    expect(settled[0]!.paidInPaise).toBe(rupees(500));
    expect(settled[1]!.paidInPaise).toBe(0);
  });

  it('settles everything when the invoice is paid in full', () => {
    const settled = settleByHead(lines, rupees(12_000));

    expect(settled.every((s) => s.paidInPaise === s.netInPaise)).toBe(true);
  });

  /** A refund takes the paid total down; the waterfall simply recomputes. */
  it('unsettles the last head first when money is taken back', () => {
    const settled = settleByHead(lines, rupees(2_400));

    expect(settled[0]!.paidInPaise).toBe(rupees(2_000));
    expect(settled[1]!.paidInPaise).toBe(rupees(400));
  });

  it('counts a line net of its own discount', () => {
    const discounted: SettleableLine[] = [
      { feeHeadId: 'transport', amountInPaise: rupees(2_000), discountInPaise: rupees(500) },
      { feeHeadId: 'tuition', amountInPaise: rupees(10_000), discountInPaise: 0 },
    ];

    const settled = settleByHead(discounted, rupees(1_500));
    expect(settled[0]!.netInPaise).toBe(rupees(1_500));
    expect(settled[0]!.paidInPaise).toBe(rupees(1_500));
    expect(settled[1]!.paidInPaise).toBe(0);
  });

  /** Nothing paid, nothing odd. */
  it('pays nothing off an unpaid invoice', () => {
    expect(settleByHead(lines, 0).every((s) => s.paidInPaise === 0)).toBe(true);
  });

  /**
   * More paid than billed — an overpayment the office has not yet refunded.
   * No line may show more paid than it was for.
   */
  it('never pays a head more than it was billed', () => {
    const settled = settleByHead(lines, rupees(20_000));

    expect(settled.every((s) => s.paidInPaise === s.netInPaise)).toBe(true);
  });
});
