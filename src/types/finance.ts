export type AssetBucket = string;
export type BankBucket = string;

export interface AssetGoal {
  id: string;
  user_id: string;
  slug: string;
  label: string;
  color: string;
  target_eur: number | null;
  sort_order: number;
}

export type AllocationScope = string;
export type InvestorObjective = string;
export type RiskProfile = 'prudente' | 'bilanciato' | 'dinamico';

export type DiversifierOption = 'gold' | 'reit' | 'crypto' | 'btp_focus';
export type ConfiguratorMode = 'simple' | 'advanced';
export type AllocationSource = 'profile' | 'preset' | 'manual';

export interface InvestorProfile {
  age: number;
  incomeStability: 'fisso' | 'misto' | 'variabile';
  emergencyMonthsTarget: number;
  maxDrawdownComfort: 10 | 20 | 35;
  debtBurden?: 'nessuno' | 'gestibile' | 'alto';
  familyStatus?: 'single' | 'couple_dual' | 'family_dependents';
  housingStatus?: 'renting' | 'owner_mortgage' | 'owner_free';
  hasPensionFund?: boolean;
  experienceLevel?: 'beginner' | 'intermediate' | 'expert';
}

export interface ScopeStrategyState {
  riskProfile: RiskProfile;
  horizonYears: number;
  stylePreference?: string;
  configuratorMode?: ConfiguratorMode;
  allocationSource?: AllocationSource;
  enabledDiversifiers?: DiversifierOption[];
  activeStrategyLabel?: string;
  macroTargets: Record<string, number>;
  assetTargets: Record<string, number>;
}

export interface TargetAllocationConfig {
  mode: 'macro' | 'asset';
  scope?: AllocationScope;
  objective?: InvestorObjective;
  riskProfile?: RiskProfile;
  horizonYears?: number;
  configuratorMode?: ConfiguratorMode;
  allocationSource?: AllocationSource;
  enabledDiversifiers?: DiversifierOption[];
  activeStrategyLabel?: string;
  macroTargets: Record<string, number>;
  assetTargets: Record<string, number>;
  investorProfile?: InvestorProfile;
  strategiesByScope?: Record<string, ScopeStrategyState>;
}

export interface UserSettings {
  user_id: string;
  nw_goal_eur: number;
  house_goal_eur?: number;
  base_currency: string;
  target_allocation_json?: Partial<TargetAllocationConfig> | null;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  sort_order: number;
  is_active: boolean;
}

export interface Subcategory {
  id: string;
  user_id: string;
  category_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface PaymentMethod {
  id: string;
  user_id: string;
  name: string;
  is_default: boolean;
  is_active: boolean;
}

export interface RecurringExpense {
  id: string;
  user_id: string;
  category_id: string;
  subcategory_id: string | null;
  payment_method_id: string | null;
  amount: number;
  notes: string | null;
  day_of_month: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Expense {
  id: string;
  user_id: string;
  expense_date: string;
  category_id: string;
  subcategory_id: string | null;
  payment_method_id: string | null;
  amount: number;
  notes: string | null;
  recurring_expense_id: string | null;
  occurrence_month: string | null;
  created_at: string;
}

export interface IncomeEntry {
  id: string;
  user_id: string;
  year: number;
  month: number;
  entry_type: 'salary' | 'extra';
  amount: number;
  notes: string | null;
}

export interface BankAccount {
  id: string;
  user_id: string;
  name: string;
  current_balance: number;
  note: string | null;
  bucket?: BankBucket;
  goal_tag?: string;
  sort_order: number;
  updated_at: string;
}

export interface Asset {
  id: string;
  user_id: string;
  name: string;
  ticker_yahoo: string;
  ticker_gf: string | null;
  asset_type: string;
  quote_currency: string;
  status: 'active' | 'closed';
  bucket?: AssetBucket;
  goal_tag?: string;
  is_favorite?: boolean;
  notes: string | null;
  created_at: string;
}

export interface AssetTransaction {
  id: string;
  user_id: string;
  asset_id: string;
  tx_date: string;
  tx_type: 'BUY' | 'SELL';
  tag: string | null;
  quantity: number;
  unit_price_eur: number;
  total_amount_eur: number;
  realized_pnl_eur: number | null;
  notes: string | null;
  created_at: string;
}

export interface AssetPrice {
  asset_id: string;
  user_id: string;
  price_native: number;
  currency: string;
  price_eur: number;
  fx_rate_to_eur: number;
  updated_at: string;
}

export interface PacPlan {
  id: string;
  user_id: string;
  asset_id: string;
  monthly_amount_eur: number;
  frequency: string;
  execution_day: number;
  broker_note: string | null;
  is_active: boolean;
}

export interface MonthlySnapshot {
  id: string;
  user_id: string;
  snapshot_month: string;
  total_nw_eur: number;
  total_liquidity_eur: number;
  total_investments_eur: number;
  total_invested_cost_eur: number;
  details_json: {
    asset_values?: Record<string, number>;
    asset_prices?: Record<string, number>;
  };
  updated_at: string;
}

export interface ComputedPosition {
  asset: Asset;
  quantity: number;
  avgCostEur: number;
  costBasisEur: number;
  livePriceEur: number;
  priceNative: number;
  currency: string;
  priceUpdatedAt: string | null;
  marketValueEur: number;
  unrealizedPnlEur: number;
  unrealizedPnlPct: number;
  realizedPnlEur: number;
  isClosed: boolean;
}
