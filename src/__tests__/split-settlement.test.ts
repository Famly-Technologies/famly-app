import { splitEqual, splitEqualAmong, validateCustomSplit } from '@/features/expenses/split';
import {
  netPairBalances,
  outstandingSen,
  participantStatus,
  summarizeExpense,
  summarizeForUser,
  validateSettlementAmount,
} from '@/features/expenses/settlement';

describe('splitEqual', () => {
  it('splits evenly when divisible', () => {
    expect(splitEqual(900, 3)).toEqual([300, 300, 300]);
  });
  it('gives remainder sen to the first participants (matches SQL)', () => {
    expect(splitEqual(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEqual(1001, 4)).toEqual([251, 250, 250, 250]);
    expect(splitEqual(2, 3)).toEqual([1, 1, 0]);
  });
  it('always sums to the amount', () => {
    for (const amount of [1, 7, 99, 1234567, 999999999]) {
      for (let n = 1; n <= 12; n += 1) {
        const shares = splitEqual(amount, n);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(amount);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }
    }
  });
  it('rejects invalid input', () => {
    expect(() => splitEqual(100, 0)).toThrow();
    expect(() => splitEqual(10.5, 2)).toThrow();
    expect(() => splitEqual(-1, 2)).toThrow();
  });
  it('maps shares to ids in order', () => {
    expect(splitEqualAmong(500, ['a', 'b'])).toEqual([
      { userId: 'a', shareSen: 250 },
      { userId: 'b', shareSen: 250 },
    ]);
  });
});

describe('validateCustomSplit', () => {
  it('accepts shares that sum to the amount', () => {
    expect(
      validateCustomSplit(1000, [
        { userId: 'a', shareSen: 700 },
        { userId: 'b', shareSen: 300 },
      ]),
    ).toEqual({ ok: true, differenceSen: 0 });
  });
  it('reports remaining and over-allocated amounts', () => {
    expect(validateCustomSplit(1000, [{ userId: 'a', shareSen: 600 }])).toMatchObject({
      ok: false,
      error: 'SUM_MISMATCH',
      differenceSen: 400,
    });
    expect(
      validateCustomSplit(1000, [
        { userId: 'a', shareSen: 600 },
        { userId: 'b', shareSen: 500 },
      ]),
    ).toMatchObject({ ok: false, differenceSen: -100 });
  });
  it('rejects invalid shapes', () => {
    expect(validateCustomSplit(100, []).error).toBe('NO_PARTICIPANTS');
    expect(
      validateCustomSplit(100, [
        { userId: 'a', shareSen: 50 },
        { userId: 'a', shareSen: 50 },
      ]).error,
    ).toBe('DUPLICATE_PARTICIPANT');
    expect(validateCustomSplit(100, [{ userId: 'a', shareSen: -1 }]).error).toBe('INVALID_SHARE');
    expect(validateCustomSplit(100, [{ userId: 'a', shareSen: 0.5 }]).error).toBe('INVALID_SHARE');
    expect(validateCustomSplit(0, [{ userId: 'a', shareSen: 0 }]).error).toBe('ALL_ZERO');
  });
});

describe('settlements', () => {
  const participants = [
    { id: 'p1', userId: 'payer', shareSen: 334, settledSen: 334 },
    { id: 'p2', userId: 'b', shareSen: 333, settledSen: 200 },
    { id: 'p3', userId: 'c', shareSen: 333, settledSen: 0 },
  ];

  it('computes participant status', () => {
    expect(participantStatus(participants[0], 'payer')).toBe('payer');
    expect(participantStatus(participants[1], 'payer')).toBe('partial');
    expect(participantStatus(participants[2], 'payer')).toBe('unpaid');
    expect(participantStatus({ ...participants[2], settledSen: 333 }, 'payer')).toBe('settled');
  });

  it('summarizes an expense excluding the payer share', () => {
    expect(summarizeExpense(participants, 'payer')).toMatchObject({
      totalOwedSen: 666,
      settledSen: 200,
      outstandingSen: 466,
      isSettled: false,
    });
    expect(summarizeExpense([participants[0]], 'payer').isSettled).toBe(true);
  });

  it('validates settlement amounts against outstanding', () => {
    expect(outstandingSen(participants[1])).toBe(133);
    expect(validateSettlementAmount(133, 133)).toBe('OK');
    expect(validateSettlementAmount(134, 133)).toBe('TOO_MUCH');
    expect(validateSettlementAmount(0, 133)).toBe('INVALID');
    expect(validateSettlementAmount(null, 133)).toBe('INVALID');
    expect(validateSettlementAmount(10, 0)).toBe('NOTHING_DUE');
  });

  it('nets opposite debts between pairs', () => {
    const net = netPairBalances([
      { debtorId: 'a', creditorId: 'b', outstandingSen: 5000 },
      { debtorId: 'b', creditorId: 'a', outstandingSen: 2000 },
      { debtorId: 'c', creditorId: 'a', outstandingSen: 1000 },
      { debtorId: 'd', creditorId: 'e', outstandingSen: 700 },
      { debtorId: 'e', creditorId: 'd', outstandingSen: 700 },
    ]);
    expect(net).toEqual([
      { fromUserId: 'a', toUserId: 'b', amountSen: 3000, grossSen: 5000, offsetSen: 2000 },
      { fromUserId: 'c', toUserId: 'a', amountSen: 1000, grossSen: 1000, offsetSen: 0 },
    ]);
  });

  it('summarizes balances for a user', () => {
    const rows = [
      { debtorId: 'me', creditorId: 'b', outstandingSen: 500 },
      { debtorId: 'c', creditorId: 'me', outstandingSen: 1200 },
    ];
    expect(summarizeForUser('me', rows)).toEqual({ youOweSen: 500, owedToYouSen: 1200, netSen: 700 });
  });
});
