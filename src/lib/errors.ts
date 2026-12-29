/**
 * Maps Supabase/Postgres errors to stable application error codes, which are
 * translated by the i18n layer (errors.<CODE>). Never surface raw database
 * messages to users and never log financial payloads.
 */

export const APP_ERROR_CODES = [
  'NOT_AUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'INVALID_INPUT',
  'INVALID_AMOUNT',
  'INVALID_DATE',
  'INVALID_PARTICIPANTS',
  'NOT_A_FAMILY_MEMBER',
  'ALREADY_IN_FAMILY',
  'ALREADY_MEMBER',
  'FAMILY_LIMIT_REACHED',
  'MEMBER_LIMIT_REACHED',
  'INVITE_INVALID',
  'OWNER_MUST_TRANSFER',
  'OUTSTANDING_BALANCE',
  'TRANSFER_EXPIRED',
  'SPLIT_SUM_MISMATCH',
  'EXPENSE_HAS_SETTLEMENTS',
  'NOTHING_TO_SETTLE',
  'ALREADY_SETTLED',
  'INVALID_SETTLEMENT_AMOUNT',
  'DUPLICATE_SETTLEMENT',
  'BILL_INACTIVE',
  'BILL_ALREADY_PAID',
  'ONLY_LATEST_PAYMENT_UNDOABLE',
  'DUPLICATE_BILL',
  'BUDGET_LIMIT_REACHED',
  'DUPLICATE_BUDGET',
  'SHOPPING_LIST_LIMIT_REACHED',
  'REMINDER_LIMIT_REACHED',
  'FINANCE_RESTRICTED',
  'PLUS_REQUIRED',
  'GOAL_LIMIT_REACHED',
  'GOAL_BALANCE_NEGATIVE',
  'MOCK_BILLING_DISABLED',
  'BILLING_UNAVAILABLE',
  'PURCHASE_FAILED',
  'BILLING_SYNC_FAILED',
  'NETWORK',
  'INVALID_CREDENTIALS',
  'EMAIL_NOT_CONFIRMED',
  'EMAIL_TAKEN',
  'WEAK_PASSWORD',
  'RATE_LIMITED',
  'UNKNOWN',
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export class AppError extends Error {
  readonly code: AppErrorCode;
  constructor(code: AppErrorCode, cause?: unknown) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}

interface ErrorLike {
  message?: unknown;
  code?: unknown;
  status?: unknown;
  name?: unknown;
}

function isKnownCode(value: string): value is AppErrorCode {
  return (APP_ERROR_CODES as readonly string[]).includes(value);
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const e = (typeof error === 'object' && error !== null ? error : {}) as ErrorLike;
  const message = typeof e.message === 'string' ? e.message : '';
  const code = typeof e.code === 'string' ? e.code : '';

  if (isKnownCode(message)) return new AppError(message, error);

  // Postgres error codes surfaced by PostgREST
  if (code === '23505') {
    if (message.includes('bills_no_duplicates')) return new AppError('DUPLICATE_BILL', error);
    if (message.includes('budgets_family_id_category_key')) return new AppError('DUPLICATE_BUDGET', error);
    return new AppError('INVALID_INPUT', error);
  }
  if (code === '23514' || code === '22P02' || code === '22001' || code === '23502') return new AppError('INVALID_INPUT', error);
  if (code === '42501' || code === 'PGRST301') return new AppError('FORBIDDEN', error);
  if (code === 'PGRST116') return new AppError('NOT_FOUND', error);

  // Supabase Auth error codes
  switch (code) {
    case 'invalid_credentials':
      return new AppError('INVALID_CREDENTIALS', error);
    case 'email_not_confirmed':
      return new AppError('EMAIL_NOT_CONFIRMED', error);
    case 'user_already_exists':
    case 'email_exists':
      return new AppError('EMAIL_TAKEN', error);
    case 'weak_password':
      return new AppError('WEAK_PASSWORD', error);
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return new AppError('RATE_LIMITED', error);
    default:
      break;
  }

  if (/network|fetch failed|Failed to fetch|Network request failed/i.test(message)) {
    return new AppError('NETWORK', error);
  }
  return new AppError('UNKNOWN', error);
}

type DataOf<R> = R extends { error: null; data: infer D } ? D : never;

/** Throws a mapped AppError when a Supabase response carries an error. */
export function unwrap<R extends { data: unknown; error: unknown }>(result: R): DataOf<R> {
  if (result.error) throw toAppError(result.error);
  return result.data as DataOf<R>;
}

/** Like unwrap, for `.single()` queries: a missing row becomes NOT_FOUND. */
export function unwrapOne<R extends { data: unknown; error: unknown }>(result: R): NonNullable<DataOf<R>> {
  const data = unwrap(result);
  if (data === null || data === undefined) throw new AppError('NOT_FOUND');
  return data as NonNullable<DataOf<R>>;
}
