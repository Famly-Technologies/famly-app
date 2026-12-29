/**
 * Database types for the Supabase schema in supabase/migrations.
 *
 * Hand-maintained to match the migrations. You can regenerate a full version
 * with `npx supabase gen types typescript --project-id <ref>` — keep the
 * exported aliases at the bottom of this file stable for the app code.
 */

export type FamilyRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type SplitType = 'EQUAL' | 'CUSTOM';
export type WalletTxType = 'INCOME' | 'EXPENSE';
export type BillRecurrence = 'NONE' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
export type EventRecurrence = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type SubscriptionPlan = 'FREE' | 'PLUS';
export type SubscriptionStatus = 'ACTIVE' | 'TRIALING' | 'GRACE' | 'EXPIRED' | 'CANCELLED';
export type SubscriptionProvider = 'NONE' | 'REVENUECAT' | 'APPLE' | 'GOOGLE' | 'MOCK';
export type BillingPeriod = 'MONTHLY' | 'YEARLY';
export type FinanceVisibility = 'ALL_MEMBERS' | 'ADMINS_ONLY';
export type Language = 'en' | 'ms';
export type FeedbackCategory = 'idea' | 'bug' | 'other';

export type ProfileRow = {
  id: string;
  full_name: string;
  avatar_path: string | null;
  preferred_language: Language;
  currency: string;
  timezone: string;
  onboarded_at: string | null;
  dismissed_tips: string[];
  tips_disabled: boolean;
  created_at: string;
  updated_at: string;
};

export type NotificationPreferencesRow = {
  user_id: string;
  bills_upcoming: boolean;
  bills_overdue: boolean;
  settlements: boolean;
  events: boolean;
  invitations: boolean;
  shopping: boolean;
  bill_reminder_days: number;
  updated_at: string;
};

export type PushTokenRow = {
  id: string;
  user_id: string;
  token: string;
  platform: 'ios' | 'android' | 'web';
  created_at: string;
  last_seen_at: string;
};

export type FamilyRow = {
  id: string;
  name: string;
  avatar_path: string | null;
  owner_id: string | null;
  created_by: string | null;
  finance_visibility: FinanceVisibility;
  created_at: string;
  updated_at: string;
};

export type FamilyMemberRow = {
  family_id: string;
  user_id: string;
  role: FamilyRole;
  joined_at: string;
};

export type SubscriptionRow = {
  family_id: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider: SubscriptionProvider;
  billing_period: BillingPeriod | null;
  current_period_end: string | null;
  will_renew: boolean;
  provider_customer_id: string | null;
  provider_product_id: string | null;
  updated_at: string;
};

export type FamilyInvitationRow = {
  id: string;
  family_id: string;
  code: string;
  created_by: string | null;
  expires_at: string;
  max_uses: number;
  use_count: number;
  revoked_at: string | null;
  created_at: string;
};

export type OwnershipTransferRow = {
  id: string;
  family_id: string;
  from_user: string;
  to_user: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  expires_at: string;
  created_at: string;
  resolved_at: string | null;
};

export type ActivityLogRow = {
  id: number;
  family_id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  label: string | null;
  created_at: string;
};

export type ExpenseRow = {
  id: string;
  family_id: string;
  title: string;
  amount_sen: number;
  category: string;
  expense_date: string;
  notes: string | null;
  paid_by: string | null;
  split_type: SplitType;
  is_settled: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ExpenseParticipantRow = {
  id: string;
  expense_id: string;
  family_id: string;
  user_id: string | null;
  share_sen: number;
  settled_sen: number;
  position: number;
};

export type ExpenseSettlementRow = {
  id: string;
  family_id: string;
  expense_id: string;
  participant_id: string;
  from_user: string | null;
  to_user: string | null;
  amount_sen: number;
  note: string | null;
  client_ref: string;
  recorded_by: string | null;
  settled_at: string;
};

export type WalletTransactionRow = {
  id: string;
  family_id: string;
  type: WalletTxType;
  amount_sen: number;
  category: string;
  description: string;
  occurred_on: string;
  member_id: string | null;
  notes: string | null;
  expense_id: string | null;
  bill_payment_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type BudgetRow = {
  id: string;
  family_id: string;
  category: string;
  monthly_limit_sen: number;
  alert_threshold_pct: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SavingsGoalRow = {
  id: string;
  family_id: string;
  name: string;
  icon: string;
  target_sen: number;
  target_date: string | null;
  notes: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SavingsGoalEntryRow = {
  id: string;
  family_id: string;
  goal_id: string;
  amount_sen: number;
  member_id: string | null;
  entry_date: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type BillRow = {
  id: string;
  family_id: string;
  name: string;
  provider: string | null;
  amount_sen: number;
  category: string;
  recurrence: BillRecurrence;
  interval_days: number | null;
  next_due_date: string;
  anchor_day: number;
  assigned_to: string | null;
  reminders_enabled: boolean;
  reminder_days_before: number;
  notes: string | null;
  is_active: boolean;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type BillPaymentRow = {
  id: string;
  family_id: string;
  bill_id: string;
  due_date: string;
  amount_sen: number;
  paid_on: string;
  paid_by: string | null;
  note: string | null;
  recorded_by: string | null;
  created_at: string;
};

export type ShoppingListRow = {
  id: string;
  family_id: string;
  name: string;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ShoppingItemRow = {
  id: string;
  family_id: string;
  list_id: string;
  name: string;
  quantity: number;
  unit: string | null;
  estimated_price_sen: number | null;
  category: string;
  assigned_to: string | null;
  notes: string | null;
  is_purchased: boolean;
  purchased_by: string | null;
  purchased_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CalendarEventRow = {
  id: string;
  family_id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  recurrence: EventRecurrence;
  recurrence_until: string | null;
  reminder_minutes: number[];
  color: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type EventParticipantRow = {
  event_id: string;
  family_id: string;
  user_id: string;
};

export type MemberBalanceRow = {
  family_id: string;
  debtor_id: string;
  creditor_id: string;
  outstanding_sen: number;
  expense_count: number;
};

// ---------------------------------------------------------------------------
// Supabase generic shape
// ---------------------------------------------------------------------------
type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type ReadOnly<Row> = Table<Row, never, never>;

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        ProfileRow,
        never,
        Partial<
          Pick<
            ProfileRow,
            'full_name' | 'avatar_path' | 'preferred_language' | 'currency' | 'timezone' | 'onboarded_at' | 'dismissed_tips' | 'tips_disabled'
          >
        >
      >;
      notification_preferences: Table<
        NotificationPreferencesRow,
        Partial<Omit<NotificationPreferencesRow, 'updated_at'>> & { user_id: string },
        Partial<Omit<NotificationPreferencesRow, 'user_id' | 'updated_at'>>
      >;
      push_tokens: ReadOnly<PushTokenRow>;
      families: Table<FamilyRow, never, Partial<Pick<FamilyRow, 'name' | 'avatar_path' | 'finance_visibility'>>>;
      family_members: ReadOnly<FamilyMemberRow>;
      subscriptions: ReadOnly<SubscriptionRow>;
      family_invitations: ReadOnly<FamilyInvitationRow>;
      ownership_transfers: ReadOnly<OwnershipTransferRow>;
      family_activity_logs: ReadOnly<ActivityLogRow>;
      expenses: ReadOnly<ExpenseRow>;
      expense_participants: ReadOnly<ExpenseParticipantRow>;
      expense_settlements: ReadOnly<ExpenseSettlementRow>;
      wallet_transactions: Table<
        WalletTransactionRow,
        Pick<WalletTransactionRow, 'family_id' | 'type' | 'amount_sen' | 'category' | 'description' | 'occurred_on'> &
          Partial<Pick<WalletTransactionRow, 'member_id' | 'notes'>>,
        Partial<Pick<WalletTransactionRow, 'type' | 'amount_sen' | 'category' | 'description' | 'occurred_on' | 'member_id' | 'notes'>>
      >;
      budgets: Table<
        BudgetRow,
        Pick<BudgetRow, 'family_id' | 'category' | 'monthly_limit_sen'> & Partial<Pick<BudgetRow, 'alert_threshold_pct'>>,
        Partial<Pick<BudgetRow, 'monthly_limit_sen' | 'alert_threshold_pct'>>
      >;
      savings_goals: Table<
        SavingsGoalRow,
        Pick<SavingsGoalRow, 'family_id' | 'name' | 'target_sen'> & Partial<Pick<SavingsGoalRow, 'icon' | 'target_date' | 'notes'>>,
        Partial<Pick<SavingsGoalRow, 'name' | 'icon' | 'target_sen' | 'target_date' | 'notes' | 'completed_at'>>
      >;
      savings_goal_entries: Table<
        SavingsGoalEntryRow,
        Pick<SavingsGoalEntryRow, 'family_id' | 'goal_id' | 'amount_sen' | 'entry_date'> &
          Partial<Pick<SavingsGoalEntryRow, 'member_id' | 'note'>>,
        never
      >;
      bills: Table<
        BillRow,
        Pick<BillRow, 'family_id' | 'name' | 'amount_sen' | 'category' | 'recurrence' | 'next_due_date'> &
          Partial<
            Pick<BillRow, 'provider' | 'interval_days' | 'assigned_to' | 'reminders_enabled' | 'reminder_days_before' | 'notes'>
          >,
        Partial<
          Pick<
            BillRow,
            | 'name'
            | 'provider'
            | 'amount_sen'
            | 'category'
            | 'recurrence'
            | 'interval_days'
            | 'next_due_date'
            | 'assigned_to'
            | 'reminders_enabled'
            | 'reminder_days_before'
            | 'notes'
            | 'is_active'
          >
        >
      >;
      bill_payments: ReadOnly<BillPaymentRow>;
      shopping_lists: Table<
        ShoppingListRow,
        Pick<ShoppingListRow, 'family_id' | 'name'>,
        Partial<Pick<ShoppingListRow, 'name' | 'archived_at'>>
      >;
      shopping_items: Table<
        ShoppingItemRow,
        Pick<ShoppingItemRow, 'family_id' | 'list_id' | 'name'> &
          Partial<
            Pick<ShoppingItemRow, 'quantity' | 'unit' | 'estimated_price_sen' | 'category' | 'assigned_to' | 'notes' | 'is_purchased'>
          >,
        Partial<
          Pick<ShoppingItemRow, 'name' | 'quantity' | 'unit' | 'estimated_price_sen' | 'category' | 'assigned_to' | 'notes' | 'is_purchased'>
        >
      >;
      calendar_events: Table<
        CalendarEventRow,
        Pick<CalendarEventRow, 'family_id' | 'title' | 'starts_at' | 'ends_at'> &
          Partial<
            Pick<
              CalendarEventRow,
              'description' | 'location' | 'all_day' | 'recurrence' | 'recurrence_until' | 'reminder_minutes' | 'color'
            >
          >,
        Partial<
          Pick<
            CalendarEventRow,
            | 'title'
            | 'description'
            | 'location'
            | 'starts_at'
            | 'ends_at'
            | 'all_day'
            | 'recurrence'
            | 'recurrence_until'
            | 'reminder_minutes'
            | 'color'
          >
        >
      >;
      event_participants: Table<EventParticipantRow, EventParticipantRow, never>;
    };
    Views: {
      member_balances: { Row: MemberBalanceRow; Relationships: [] };
    };
    Functions: {
      create_family: { Args: { p_name: string; p_avatar_path?: string | null }; Returns: string };
      create_invitation: {
        Args: { p_family_id: string; p_valid_hours?: number; p_max_uses?: number };
        Returns: FamilyInvitationRow;
      };
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: undefined };
      preview_invitation: {
        Args: { p_code: string };
        Returns: { family_id: string; family_name: string; member_count: number; expires_at: string };
      };
      accept_invitation: { Args: { p_code: string }; Returns: string };
      leave_family: { Args: { p_family_id: string }; Returns: undefined };
      remove_family_member: { Args: { p_family_id: string; p_user_id: string }; Returns: undefined };
      set_member_role: { Args: { p_family_id: string; p_user_id: string; p_role: FamilyRole }; Returns: undefined };
      request_ownership_transfer: { Args: { p_family_id: string; p_to_user: string }; Returns: string };
      respond_ownership_transfer: { Args: { p_transfer_id: string; p_accept: boolean }; Returns: undefined };
      cancel_ownership_transfer: { Args: { p_transfer_id: string }; Returns: undefined };
      get_family_entitlements: { Args: { p_family_id: string }; Returns: unknown };
      dev_set_mock_subscription: { Args: { p_family_id: string; p_period: BillingPeriod | null }; Returns: undefined };
      register_push_token: { Args: { p_token: string; p_platform: string }; Returns: undefined };
      delete_my_account: { Args: Record<string, never>; Returns: undefined };
      submit_feedback: {
        Args: {
          p_category: FeedbackCategory;
          p_message: string;
          p_rating?: number | null;
          p_app_version?: string | null;
          p_platform?: 'ios' | 'android' | 'web' | null;
          p_family_id?: string | null;
        };
        Returns: undefined;
      };
      save_expense: {
        Args: {
          p_family_id: string;
          p_expense_id: string | null;
          p_title: string;
          p_amount_sen: number;
          p_category: string;
          p_expense_date: string;
          p_notes: string | null;
          p_paid_by: string;
          p_split_type: SplitType;
          p_participants: { user_id: string; share_sen?: number }[];
          p_record_in_wallet?: boolean;
        };
        Returns: string;
      };
      record_settlement: {
        Args: { p_participant_id: string; p_amount_sen: number; p_client_ref: string; p_note?: string | null };
        Returns: string;
      };
      settle_all_between: {
        Args: { p_family_id: string; p_debtor: string; p_creditor: string; p_client_ref: string };
        Returns: { count: number; total_sen: number };
      };
      delete_settlement: { Args: { p_settlement_id: string }; Returns: undefined };
      mark_bill_paid: {
        Args: {
          p_bill_id: string;
          p_amount_sen: number;
          p_paid_on: string;
          p_note?: string | null;
          p_record_in_wallet?: boolean;
        };
        Returns: string;
      };
      undo_bill_payment: { Args: { p_payment_id: string }; Returns: undefined };
      wallet_totals: {
        Args: { p_family_id: string };
        Returns: { income_sen: number; expense_sen: number; balance_sen: number }[];
      };
      wallet_monthly_summary: {
        Args: { p_family_id: string; p_months?: number };
        Returns: { month: string; income_sen: number; expense_sen: number }[];
      };
      wallet_category_breakdown: {
        Args: { p_family_id: string; p_month: string };
        Returns: { type: WalletTxType; category: string; total_sen: number; tx_count: number }[];
      };
    };
    Enums: {
      family_role: FamilyRole;
      split_type: SplitType;
      wallet_tx_type: WalletTxType;
      bill_recurrence: BillRecurrence;
      event_recurrence: EventRecurrence;
      subscription_plan: SubscriptionPlan;
      subscription_status: SubscriptionStatus;
      subscription_provider: SubscriptionProvider;
      billing_period: BillingPeriod;
      finance_visibility: FinanceVisibility;
    };
    CompositeTypes: Record<string, never>;
  };
};
