import { formatSen, formatSenCompact, multiplySen, parseMoneyToSen, senToInput, sumSen } from '@/lib/money';

describe('parseMoneyToSen', () => {
  it.each([
    ['12', 1200],
    ['12.5', 1250],
    ['12.50', 1250],
    ['0.10', 10],
    ['.99', 99],
    ['1,234.56', 123456],
    ['RM 9.90', 990],
    ['rm12', 1200],
    [' 100 ', 10000],
    ['0', 0],
  ])('parses %p as %p sen', (input, expected) => {
    expect(parseMoneyToSen(input)).toBe(expected);
  });

  it.each(['', 'abc', '12.345', '-5', '1e3', '12..5', '10,00.00.1', 'RM', '99999999999'])('rejects %p', (input) => {
    expect(parseMoneyToSen(input)).toBeNull();
  });

  it('avoids floating point errors (0.1 + 0.2 style inputs)', () => {
    expect(parseMoneyToSen('0.29')).toBe(29);
    expect(parseMoneyToSen('1.15')).toBe(115);
    expect(parseMoneyToSen('4.35')).toBe(435);
  });

  it('rejects amounts above the server maximum', () => {
    expect(parseMoneyToSen('10000000.00')).toBe(1_000_000_000);
    expect(parseMoneyToSen('10000000.01')).toBeNull();
  });
});

describe('formatSen', () => {
  it('formats MYR with thousands separators', () => {
    expect(formatSen(123456)).toBe('RM1,234.56');
    expect(formatSen(5)).toBe('RM0.05');
    expect(formatSen(0)).toBe('RM0.00');
    expect(formatSen(100000000)).toBe('RM1,000,000.00');
  });
  it('handles sign and symbol options', () => {
    expect(formatSen(-2500)).toBe('-RM25.00');
    expect(formatSen(2500, { signed: true })).toBe('+RM25.00');
    expect(formatSen(2500, { showSymbol: false })).toBe('25.00');
  });
  it('compacts large values', () => {
    expect(formatSenCompact(150000)).toBe('RM1.5k');
    expect(formatSenCompact(9900)).toBe('RM99');
    expect(formatSenCompact(250000000)).toBe('RM2.5M');
  });
});

describe('arithmetic helpers', () => {
  it('round-trips through the input representation', () => {
    expect(senToInput(1290)).toBe('12.90');
    expect(parseMoneyToSen(senToInput(9990))).toBe(9990);
  });
  it('sums and multiplies integers', () => {
    expect(sumSen([10, 20, 30])).toBe(60);
    expect(multiplySen(750, 3)).toBe(2250);
    expect(() => multiplySen(750, 1.5)).toThrow();
  });
});
