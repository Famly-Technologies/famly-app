/**
 * Money helpers. All amounts are integers in minor units (sen; 1 RM = 100 sen).
 * Never use floating point arithmetic on money: parsing is string based and all
 * arithmetic is integer arithmetic.
 */

export type Sen = number;

/** Server-side constraint: max single amount RM 10,000,000.00. */
export const MAX_AMOUNT_SEN = 1_000_000_000;

export const DEFAULT_CURRENCY = 'MYR';

const CURRENCY_SYMBOLS: Record<string, string> = {
  MYR: 'RM',
  SGD: 'S$',
  USD: '$',
  IDR: 'Rp',
  BND: 'B$',
};

export function currencySymbol(currency: string = DEFAULT_CURRENCY): string {
  return CURRENCY_SYMBOLS[currency] ?? currency;
}

export function isValidSen(value: unknown): value is Sen {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_AMOUNT_SEN;
}

/**
 * Parse user input such as "12", "12.5", "1,234.50", "RM 9.90" into sen.
 * Returns null when the input is not a valid non-negative amount with at most
 * two decimal places.
 */
export function parseMoneyToSen(input: string): Sen | null {
  const cleaned = input
    .trim()
    .replace(/^(RM|MYR)\s*/i, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(cleaned) && !/^\.\d{1,2}$/.test(cleaned)) {
    return null;
  }
  const [wholePart, fracPart = ''] = cleaned.split('.');
  const whole = wholePart === '' ? 0 : Number.parseInt(wholePart, 10);
  const frac = Number.parseInt((fracPart + '00').slice(0, 2), 10);
  const sen = whole * 100 + frac;
  if (!Number.isSafeInteger(sen) || sen > MAX_AMOUNT_SEN) {
    return null;
  }
  return sen;
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Format sen as a currency string, e.g. 123450 -> "RM1,234.50". */
export function formatSen(
  sen: Sen,
  options: { currency?: string; showSymbol?: boolean; signed?: boolean } = {},
): string {
  const { currency = DEFAULT_CURRENCY, showSymbol = true, signed = false } = options;
  const value = Math.trunc(sen);
  const negative = value < 0;
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100).toString();
  const frac = (abs % 100).toString().padStart(2, '0');
  const body = `${showSymbol ? currencySymbol(currency) : ''}${groupThousands(whole)}.${frac}`;
  if (negative) return `-${body}`;
  if (signed && value > 0) return `+${body}`;
  return body;
}

/**
 * An amount in the currency of the customer's App Store / Google Play account.
 * Family money is always ringgit; only store prices can be in another currency.
 */
export function formatStoreAmount(hundredths: number, currency: string): string {
  if (currency === DEFAULT_CURRENCY) return formatSen(hundredths);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(hundredths / 100);
  } catch {
    return `${currency} ${(hundredths / 100).toFixed(2)}`;
  }
}

/** Compact format for charts: RM1.2k, RM3.4M. */
export function formatSenCompact(sen: Sen, currency: string = DEFAULT_CURRENCY): string {
  const abs = Math.abs(sen);
  const sign = sen < 0 ? '-' : '';
  const symbol = currencySymbol(currency);
  if (abs >= 100_000_000) return `${sign}${symbol}${(Math.round(abs / 10_000_000) / 10).toString()}M`;
  if (abs >= 100_000) return `${sign}${symbol}${(Math.round(abs / 10_000) / 10).toString()}k`;
  return `${sign}${symbol}${Math.round(abs / 100).toString()}`;
}

/** Digits an amount input keeps: enough for MAX_AMOUNT_SEN (RM10,000,000.00); larger values fail validation. */
const MAX_INPUT_DIGITS = 10;

/**
 * Cash-machine style amount entry: keeps the digits of what was typed and puts
 * the decimal point before the last two, e.g. "1" -> "0.01", "12.345" -> "123.45",
 * "0.0" (after deleting) -> "". Output always parses with parseMoneyToSen.
 */
export function formatCentsInput(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_INPUT_DIGITS);
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  return `${padded.slice(0, -2)}.${padded.slice(-2)}`;
}

/** Plain editable representation, e.g. 123450 -> "1234.50". */
export function senToInput(sen: Sen | null | undefined): string {
  if (sen === null || sen === undefined) return '';
  return `${Math.floor(sen / 100)}.${(sen % 100).toString().padStart(2, '0')}`;
}

export function sumSen(values: readonly Sen[]): Sen {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return total;
}

/** Multiply a unit price by an integer quantity (both integers). */
export function multiplySen(unitSen: Sen, quantity: number): Sen {
  if (!Number.isInteger(quantity)) {
    throw new Error('quantity must be an integer');
  }
  return unitSen * quantity;
}
