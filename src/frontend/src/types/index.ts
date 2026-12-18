export interface ImportNotificationData {
  job_id: number;
  filename?: string;
  row_count?: number;
}

export interface GroupInvitationData {
  member_id: number;
  inviter_name?: string;
  group_id?: number;
}

export interface CategorySuggestionData {
  count: number;
  suggestions: {
    expense_id: number;
    description: string;
    amount: number;
    date: string;
    suggested_category_id: number;
    category_name: string;
    parent_name?: string | null;
    confidence: number;
  }[];
}

export interface BaseNotification {
  id: number;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
}

export interface ImportNotification extends BaseNotification {
  type: "import_ready" | "import_failed";
  data: ImportNotificationData;
}

export interface GroupInvitationNotification extends BaseNotification {
  type: "group_invitation";
  data: GroupInvitationData;
}

export interface CategorySuggestionNotification extends BaseNotification {
  type: "category_suggestions";
  data: CategorySuggestionData;
}

export interface GenericNotification extends BaseNotification {
  type: string;
  data: Record<string, unknown>;
}

export type Notification =
  | ImportNotification
  | GroupInvitationNotification
  | CategorySuggestionNotification
  | GenericNotification;

export interface GroupMember {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  role: string;
  status: string;
  joined_at: string;
}

export interface FamilyGroup {
  id: number;
  name: string;
  members: GroupMember[];
}

export interface AuthToken {
  access_token: string;
  token_type: string;
  mfa_required?: boolean;
  force_password_change?: boolean;
}

export interface User {
  id: number;
  dni?: string | null;
  full_name: string;
  email: string;
  is_active: boolean;
  created_at: string;
  provider?: string | null;
  avatar_url?: string | null;
  mfa_enabled?: boolean;
  email_verified?: boolean;
  onboarding_completed?: boolean;
  is_admin?: boolean;
  is_blocked?: boolean;
  whats_new_dismissed_version?: string | null;
}

export interface Category {
  id: number;
  name: string;
  color: string;
  keywords: string;
  parent_id?: number | null;
  budget_group?: string;
}

// ── Internal categorization review (issue #466, admin-only) ──────────

export type CategorizationReviewStatus = "pending" | "accepted" | "rejected" | "investigated";

export interface CategorizationReview {
  id: number;
  expense_id: number;
  user_id: number;
  date: string | null;
  description: string | null;
  amount: number | null;
  currency: string | null;
  current_category_id: number | null;
  current_category_name: string | null;
  suggested_category_id: number | null;
  suggested_category_name: string | null;
  score: number;
  source: "rules" | "rules+llm";
  reason: string;
  status: CategorizationReviewStatus;
  detector_version: string;
  created_at: string | null;
  reviewed_at: string | null;
}

export interface ReviewSignal {
  weight: number;
  [key: string]: unknown;
}

export interface ReviewEvidence {
  detector_version?: string;
  merchant_key?: string;
  current_category?: { id: number; name: string; keywords: string };
  signals?: Record<string, ReviewSignal>;
  llm?: {
    is_mismatch: boolean;
    confidence: number;
    suggested_category_id: number | null;
    reason: string | null;
  };
  suggested_category?: { id: number; name: string };
}

export interface CategorizationReviewDetail extends CategorizationReview {
  evidence: ReviewEvidence;
  available_categories: Category[];
}

export interface ReviewsSummary {
  total: number;
  by_status: Record<string, number>;
  by_signal: Record<string, number>;
  by_source: Record<string, number>;
  observed_precision: number | null;
  manual_precision?: number | null;
  bulk_accepted?: number;
}

export interface CategorizationReviewsResponse {
  items: CategorizationReview[];
  total: number;
  page: number;
  per_page: number;
  summary: ReviewsSummary;
}

export interface ReviewFilters {
  status?: string;
  user_id?: number;
  min_score?: number;
  max_score?: number;
  date_from?: string;
  date_to?: string;
  search?: string;
  signal?: string;
  page?: number;
  per_page?: number;
}

export interface BulkAcceptResult {
  candidates: number;
  accepted: number;
  skipped_without_suggestion: number;
  skipped_stale: number;
  skipped_missing_category: number;
  dry_run: boolean;
  max_items: number;
  min_score: number;
}

export interface Budget {
  id: number;
  category_id: number;
  category_name: string;
  category_color: string;
  amount: number;
  currency: string;
  alert_threshold: number;
  alert_thresholds: number[] | null;
  rollover: boolean;
  is_active: boolean;
}

export interface BudgetGroup {
  id: number;
  name: string;
  display_name: string;
  percentage: number;
  amount: number;
  currency: string;
  spent: number;
  committed: number;
  available: number;
  alert_thresholds: number[] | null;
  categories: BudgetGroupCategory[];
  is_active: boolean;
}

export interface BudgetGroupCategory {
  category_id: number;
  category_name: string;
  category_color: string;
  budgeted: number;
  spent: number;
}

export interface BudgetSummaryItem {
  category_id: number | null;
  category_name: string;
  category_color: string;
  budget_group: string;
  currency?: string;
  budget_amount: number;
  spent_amount: number;
  avg_monthly: number;
  months_with_data: number;
  percentage: number;
  status: "ok" | "warning" | "exceeded" | "no_budget";
  has_budget: boolean;
  alert_thresholds?: number[] | null;
  children: BudgetSummaryItem[];
}

export interface BudgetSummaryResponse {
  month: string;
  currency: string;
  fx_rate?: number | null;
  fx_rate_date?: string | null;
  fx_rate_source?: string | null;
  total_budget: number;
  total_spent: number;
  total_percentage: number;
  categories: BudgetSummaryItem[];
  trend_6m: BudgetTrendPoint[];
}

export interface BudgetTrendPoint {
  month: string;
  total: number;
}

export interface BudgetEvent {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  total_amount: number;
  spent: number;
  categories: { category_id: number; amount: number }[];
  is_active: boolean;
}

export interface BudgetSuggestion {
  category_id: number;
  category_name: string;
  category_color: string;
  avg_monthly: number;
  months_with_data: number;
  suggested: number;
  currency?: string;
  has_budget: boolean;
  current_budget: number;
}

export type BudgetPlanGroupName = "necesidades" | "gustos" | "ahorro";
export type BudgetExpenseGroupName = "necesidades" | "gustos";
export type BudgetSavingsLabel = "ahorro" | "inversion" | null;

export interface BudgetOverviewGroup {
  name: BudgetPlanGroupName;
  display_name: string;
  amount: number;
  percentage: number;
  spent: number;
  status: "ok" | "warning" | "exceeded" | "no_budget";
  budgeted_categories: number;
  unassigned: number;
}

export interface BudgetSavingsAssignment {
  id: number;
  date: string;
  amount: number;
  currency: string;
  label: BudgetSavingsLabel;
  note: string;
}

export interface BudgetSavingsAssignmentInput {
  date: string;
  amount: number;
  label?: BudgetSavingsLabel;
  note?: string;
}

export interface BudgetSavingsPrepayment {
  id: number;
  loan_id: number;
  date: string;
  amount: number;
  loan_label: string;
}

export interface BudgetSavingsSummary {
  target: number;
  assigned: number;
  percentage: number;
  remaining: number;
  met: boolean;
  ahorro_inversion: { assigned: number; accumulated: number };
  adelantos: { assigned: number; accumulated: number };
  accumulated: number;
  cutoff_month: string | null;
  manual_assignments: BudgetSavingsAssignment[];
  prepayments: BudgetSavingsPrepayment[];
}

export interface BudgetOverviewResponse {
  month: string;
  currency: string;
  has_plan: boolean;
  editable: boolean;
  cutoff_month: string | null;
  fx_rate?: number | null;
  fx_rate_date?: string | null;
  fx_rate_source?: string | null;
  totals: {
    expense_budget: number;
    expense_spent: number;
    expense_percentage: number;
    expense_remaining: number;
  };
  groups: BudgetOverviewGroup[];
  savings: BudgetSavingsSummary;
  categories: BudgetSummaryItem[];
  trend_6m: BudgetTrendPoint[];
}

export interface BudgetPlanCategoryUpdate {
  category_id: number;
  group_name?: BudgetExpenseGroupName;
  amount?: number | null;
  alert_thresholds?: number[];
}

export interface BudgetPlanUpdatePayload {
  month: string;
  groups?: Partial<Record<BudgetPlanGroupName, number>>;
  categories?: BudgetPlanCategoryUpdate[];
}

export interface CategorySuggestion {
  category_id: number;
  category_name: string;
  parent_name?: string | null;
  confidence: number;
}

export interface Account {
  id: number;
  name: string;
  type: string;
  linked_card_id?: number | null;
  linked_card_name?: string | null;
  user_id: number;
  created_at: string;
}

export interface Card {
  id: number;
  card_name: string;
  bank: string;
  holder: string;
  card_type: string;
  linked_account_id?: number | null;
  linked_account_name?: string | null;
  user_id: number;
  created_at: string;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
  card_id?: number | null;
  account_id?: number | null;
  category_id?: number | null;
  group_name?: string;
  expense_count?: number;
}

export interface Expense {
  id: number;
  date: string;
  description: string;
  amount: number;
  currency: string;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  // Derived from card_rel (computed by backend)
  card: string;
  bank: string;
  person: string;
  notes: string;
  transaction_id?: string | null;
  installment_number?: number | null;
  installment_total?: number | null;
  installment_group_id?: string | null;
  // Structured fields
  account_id?: number | null;
  card_id?: number | null;
  account_rel?: Account | null;
  card_rel?: Card | null;
  tags?: Tag[];
  is_income?: boolean;
}

export interface ExpenseCreate {
  date: string;
  description: string;
  amount: number;
  currency?: string;
  category_id?: number | null;
  notes?: string;
  transaction_id?: string | null;
  installment_number?: number | null;
  installment_total?: number | null;
  installment_group_id?: string | null;
  installment_mode?: "none" | "total" | "current";
  account_id?: number | null;
  card_id?: number | null;
  tag_ids?: number[];
}

export interface TranscriptionResponse {
  text: string;
  duration_seconds: number | null;
  unclear: boolean;
}

export interface ExpenseImageDraft {
  amount: number;
  currency: "ARS" | "USD";
  description: string;
  date: string | null;
  confidence: "high" | "medium" | "low";
  source_type: string;
  card_hint: string | null;
  installment_number?: number | null;
  installment_total?: number | null;
  amount_kind?: "none" | "total" | "installment";
}

export interface ExpenseImageResponse {
  status: "ok" | "rejected";
  drafts: ExpenseImageDraft[];
  reason: string | null;
  message: string;
}

export interface CategorySummary {
  category_id: number | null;
  category_name: string;
  category_color: string;
  parent_id?: number | null;
  parent_name?: string | null;
  parent_color?: string | null;
  total: number;
  count: number;
  previous_total?: number;
  previous_mtd_total?: number;
}

export interface PeriodSummary {
  period: string;
  total: number;
  count: number;
}

export interface CurrencySummary {
  currency: string;
  total: number;
  count: number;
  previous_total?: number;
  previous_mtd_total?: number;
}

export interface CardBySummary {
  card: string;
  bank: string;
  person: string;
  total: number;
  count: number;
}

export interface CardConsumption {
  card: string;
  bank: string;
  total_amount: number;
  count: number;
  currency: string;
  last_used: string | null;
}

export interface DashboardSummary {
  total_expenses: number;
  total_amount: number;
  total_by_account: number;
  previous_total?: number;
  previous_mtd_total?: number;
  is_current_month?: boolean;
  mtd_cutoff_day?: number | null;
  by_category: CategorySummary[];
  by_income: CategorySummary[];
  by_period: PeriodSummary[];
  by_currency: CurrencySummary[];
  by_card: CardBySummary[];
  recent_expenses: Expense[];
  trend_data: {
    history: { month: string; total: number; count: number }[];
    future_installments: Record<string, number>;
  };
}

export interface InstallmentGroup {
  installment_group_id: string;
  description: string;
  installment_total: number;
  installments_paid: number;
  remaining_installments: number;
  total_amount: number;
  installment_amount: number;
  next_date: string | null;
  next_dates: string[];
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  bank: string;
  person: string;
  currency: string;
  card: string;
  card_id: number | null;
}

export interface ScheduledExpense {
  id: number;
  installment_group_id: string;
  installment_number: number;
  installment_total: number;
  scheduled_date: string;
  amount: number;
  currency: string;
  description: string;
  status: "PENDING" | "EXECUTED" | "CANCELLED";
  category_id: number | null;
  card_id?: number | null;
  card_rel?: Card | null;
}

export interface CardSummary {
  holder: string;
  bank: string;
  card_name: string;
  card_type: string;
  account_id?: number | null;
  linked_account_name?: string | null;
  total_amount: number;
  count: number;
  currency: string;
  last_used: string | null;
  monthly?: { month: string; total: number }[];
}

export interface TagSummary {
  tag_id: number | null;
  tag_name: string;
  tag_color: string;
  group_name?: string;
  total_amount: number;
  count: number;
  currency: string;
  last_used: string | null;
  monthly: { month: string; total: number }[];
}

export interface SmartImportRow {
  date: string;
  description: string;
  amount: number;
  currency: string;
  card_header: string;
  transaction_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  installment_group_id: string | null;
  suggested_category: string | null;
  is_duplicate?: boolean;
  is_auto_generated?: boolean;
  is_scheduled?: boolean;
}

export interface DetectedCard {
  card_header: string;
  detected_bank: string;
  detected_card: string;
  card_type: string;
  matched_card_id: number | null;
  matched_card_name: string | null;
  transaction_count: number;
}

export interface CardsMappingEntry {
  card_id?: number;
  bank?: string;
  card_name?: string;
  card_type?: string;
  holder?: string;
}

export interface CardsMapping {
  [card_header: string]: CardsMappingEntry;
}

export interface ImportSummary {
  card_type: string;
  bank: string;
  closing_date: string | null;
  due_date: string | null;
  total_ars: number | null;
  total_usd: number | null;
  future_charges_ars: number | null;
  future_charges_usd: number | null;
}

export interface SmartImportPreview {
  rows: SmartImportRow[];
  raw_count: number;
  summary: ImportSummary;
  has_missing_data: boolean;
  detected_cards?: DetectedCard[];
}

export interface FileImportResult {
  filename: string;
  rows: SmartImportRow[];
  raw_count: number;
  summary: ImportSummary;
  has_missing_data: boolean;
  detected_cards?: DetectedCard[];
  cards_mapping?: CardsMapping;
  customNamingSaved?: boolean;
}

export interface AnalysisHistory {
  id: number;
  created_at: string;
  month: string | null;
  question: string | null;
  result_text: string;
  expense_count: number;
  total_amount: number;
}

export interface AITrendsProjection {
  month: string;
  projected_amount: number;
  installments_amount: number;
  note: string;
}

export interface AIMonthlyHistory {
  month: string;
  total: number;
  count: number;
  by_cat: Record<string, number>;
}

export interface Investment {
  id: number;
  ticker: string;
  name: string;
  type: string;
  broker: string;
  quantity: number;
  avg_cost: number;
  current_price: number | null;
  currency: string;
  notes: string;
  updated_at: string | null;
  cost_basis: number;
  current_value: number | null;
  pnl: number | null;
  pnl_pct: number | null;
  user_name?: string | null;
}

export interface InvestmentCreate {
  ticker?: string;
  name: string;
  type?: string;
  broker?: string;
  quantity?: number;
  avg_cost?: number;
  current_price?: number | null;
  currency?: string;
  notes?: string;
}

export interface TopMerchant {
  description: string;
  total_amount: number;
  currency: string;
  count: number;
  category_name: string | null;
  category_color: string | null;
}

export interface AITrendsResponse {
  trend: "up" | "down" | "stable";
  trend_pct: number;
  trend_explanation: string;
  top_rising_category: string | null;
  top_falling_category: string | null;
  projection: AITrendsProjection[];
  alert: string | null;
  recommendation: string;
  monthly_history: AIMonthlyHistory[];
  future_installments: Record<string, number>;
}

export interface ImportJob {
  id: number;
  filename: string;
  status: "PROCESSING" | "QUEUED" | "READY_PREVIEW" | "COMPLETED" | "FAILED";
  created_at: string;
  completed_at: string | null;
  error_message: string | null;
  preview_data: SmartImportPreview | null;
}

export interface UploadProgress {
  id: string; // UUID generado localmente
  filename: string;
  status: "uploading" | "queued" | "processing" | "ready" | "failed";
  jobId?: number; // Solo disponible después del upload
  error?: string;
  abortController?: AbortController; // Para cancelar upload
  progress?: number; // 0-100 for uploading
  startedAt?: number; // timestamp
}

// ── Admin types ──────────────────────────────────────────────

export interface AdminUser {
  id: number;
  full_name: string;
  email: string;
  is_active: boolean;
  is_admin: boolean;
  is_blocked: boolean;
  blocked_at: string | null;
  blocked_reason: string | null;
  created_at: string;
  telegram_connected: boolean;
  mfa_enabled: boolean;
  email_verified: boolean;
  provider: string | null;
  expense_count: number;
  card_count: number;
  account_count: number;
  recurring_count: number;
  is_locked: boolean;
  lock_ttl: number;
}

export interface AdminUserDetail {
  user: {
    id: number;
    full_name: string;
    email: string;
    is_active: boolean;
    is_admin: boolean;
    is_blocked: boolean;
    blocked_at: string | null;
    blocked_reason: string | null;
    created_at: string;
    telegram_connected: boolean;
    mfa_enabled: boolean;
    email_verified: boolean;
    provider: string | null;
    onboarding_completed: boolean;
  };
  stats: {
    expense_count: number;
    card_count: number;
    account_count: number;
    recurring_count: number;
    report_count: number;
  };
  security: {
    is_locked: boolean;
    lock_ttl: number;
  };
  recent_audit_logs: AuditLogEntry[];
}

export interface AuditLogEntry {
  id: number;
  user_id: number | null;
  user_email: string | null;
  action: string;
  ip_address: string | null;
  user_agent: string | null;
  details: string | null;
  created_at: string;
}

export interface ImpersonationSession {
  id: number;
  admin_id: number;
  admin_name: string;
  target_user_id: number;
  target_user_name: string;
  status: "pending" | "active" | "ended" | "rejected" | "expired";
  token: string | null;
  expires_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface ImpersonationMessage {
  id: number;
  session_id: number;
  sender_id: number;
  sender_name: string;
  message: string;
  created_at: string;
}

export interface SystemHealth {
  redis: { connected: boolean; latency_ms: number };
  database: { connected: boolean; users_count: number };
  celery: { workers: string[]; worker_count: number };
}

export interface TaskStatus {
  name: string;
  last_run: string;
  last_status: string;
}

export interface AdminSetting {
  key: string;
  value: string;
}

export interface LoginErrorsResponse {
  by_user: { user_id: number; email: string; count: number }[];
  by_ip: { ip_address: string; count: number }[];
  blocked_accounts: {
    id: number;
    email: string;
    blocked_at: string | null;
    blocked_reason: string | null;
  }[];
  redis_lockouts: { user_id: number; email: string; ttl_seconds: number }[];
}

export interface PlatformLog {
  id: number;
  level: "WARNING" | "ERROR" | "CRITICAL";
  module: string;
  message: string;
  details: string | null;
  created_at: string;
}
