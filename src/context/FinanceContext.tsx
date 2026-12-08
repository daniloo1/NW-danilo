import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  refreshLivePrices,
  supabase,
} from '../lib/supabase';
import { computePortfolioPositions } from '../lib/financeMath';
import type {
  Asset,
  AssetGoal,
  AssetPrice,
  AssetTransaction,
  BankAccount,
  Category,
  ComputedPosition,
  Expense,
  IncomeEntry,
  MonthlySnapshot,
  PacPlan,
  PaymentMethod,
  RecurringExpense,
  Subcategory,
  UserSettings,
} from '../types/finance';

interface FinanceContextValue {
  loading: boolean;
  refreshingPrices: boolean;
  userId: string | null;
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  settings: UserSettings | null;
  assetGoals: AssetGoal[];
  categories: Category[];
  subcategories: Subcategory[];
  paymentMethods: PaymentMethod[];
  defaultPaymentMethodId: string | null;
  expenses: Expense[];
  recurringExpenses: RecurringExpense[];
  incomes: IncomeEntry[];
  bankAccounts: BankAccount[];
  assets: Asset[];
  assetTransactions: AssetTransaction[];
  assetPrices: AssetPrice[];
  pacPlans: PacPlan[];
  snapshots: MonthlySnapshot[];
  positions: ComputedPosition[];
  activePositions: ComputedPosition[];
  closedPositions: ComputedPosition[];
  housePositions: ComputedPosition[];
  longTermPositions: ComputedPosition[];
  totalLiquidity: number;
  houseBankTotal: number;
  operationalLiquidityTotal: number;
  houseAssetsValue: number;
  houseFundTotal: number;
  longTermValue: number;
  longTermCost: number;
  longTermPnl: number;
  longTermPnlPct: number;
  housePacMonthly: number;
  longTermPacMonthly: number;
  totalInvestmentsValue: number;
  totalInvestmentsCost: number;
  totalNetWorth: number;
  totalPortfolioPnl: number;
  totalPortfolioPnlPct: number;
  totalRealizedPnl: number;
  lastPriceUpdate: string | null;
  reloadAll: () => Promise<void>;
  handleRefreshPrices: () => Promise<{ updated: number; failed: string[] }>;
  toggleAssetFavorite: (assetId: string, nextFavorite: boolean) => Promise<void>;
  signOut: () => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | undefined>(undefined);

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [selectedYear, setSelectedYearState] = useState<number>(() => {
    const saved = Number(localStorage.getItem('nw-selected-year'));
    return Number.isFinite(saved) && saved >= 2025 && saved <= 2030 ? saved : 2027;
  });
  const setSelectedYear = useCallback((year: number) => {
    setSelectedYearState(year);
    localStorage.setItem('nw-selected-year', String(year));
  }, []);
  const [loading, setLoading] = useState(true);
  const [refreshingPrices, setRefreshingPrices] = useState(false);

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [assetGoals, setAssetGoals] = useState<AssetGoal[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>([]);
  const [incomes, setIncomes] = useState<IncomeEntry[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetTransactions, setAssetTransactions] = useState<AssetTransaction[]>([]);
  const [assetPrices, setAssetPrices] = useState<AssetPrice[]>([]);
  const [pacPlans, setPacPlans] = useState<PacPlan[]>([]);
  const [snapshots, setSnapshots] = useState<MonthlySnapshot[]>([]);

  const loadedUserIdRef = useRef<string | null>(null);

  const loadDataForUser = useCallback(async (uid: string, showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      // Trigger idempotent recurring expenses sync before fetching expenses
      await supabase.rpc('sync_recurring_expenses');

      const [
        settingsRes,
        goalsRes,
        catsRes,
        subsRes,
        pmsRes,
        expsRes,
        recRes,
        incRes,
        banksRes,
        assetsRes,
        txsRes,
        pricesRes,
        pacRes,
        snapsRes,
      ] = await Promise.all([
        supabase.from('user_settings').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('asset_goals').select('*').order('sort_order', { ascending: true }),
        supabase.from('categories').select('*').order('sort_order', { ascending: true }),
        supabase.from('subcategories').select('*').order('sort_order', { ascending: true }),
        supabase.from('payment_methods').select('*').order('name', { ascending: true }),
        supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
        supabase.from('recurring_expenses').select('*').order('day_of_month', { ascending: true }),
        supabase.from('income_entries').select('*').order('year', { ascending: true }).order('month', { ascending: true }),
        supabase.from('bank_accounts').select('*').order('sort_order', { ascending: true }),
        supabase.from('assets').select('*').order('name', { ascending: true }),
        supabase.from('asset_transactions').select('*').order('tx_date', { ascending: false }),
        supabase.from('asset_prices').select('*'),
        supabase.from('pac_plans').select('*'),
        supabase.from('monthly_snapshots').select('*').order('snapshot_month', { ascending: true }),
      ]);

      setSettings(settingsRes.data as UserSettings | null);
      setAssetGoals((goalsRes.data as AssetGoal[]) ?? []);
      setCategories((catsRes.data as Category[]) ?? []);
      setSubcategories((subsRes.data as Subcategory[]) ?? []);
      setPaymentMethods((pmsRes.data as PaymentMethod[]) ?? []);
      setExpenses((expsRes.data as Expense[]) ?? []);
      setRecurringExpenses((recRes.data as RecurringExpense[]) ?? []);
      setIncomes((incRes.data as IncomeEntry[]) ?? []);
      setBankAccounts((banksRes.data as BankAccount[]) ?? []);
      setAssets((assetsRes.data as Asset[]) ?? []);
      setAssetTransactions((txsRes.data as AssetTransaction[]) ?? []);
      setAssetPrices((pricesRes.data as AssetPrice[]) ?? []);
      setPacPlans((pacRes.data as PacPlan[]) ?? []);
      setSnapshots((snapsRes.data as MonthlySnapshot[]) ?? []);
      loadedUserIdRef.current = uid;
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const uid = data.session?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        if (loadedUserIdRef.current !== uid) {
          loadDataForUser(uid, true);
        }
      } else {
        loadedUserIdRef.current = null;
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      if (!uid) {
        loadedUserIdRef.current = null;
        setLoading(false);
        return;
      }
      if (event === 'TOKEN_REFRESHED' || loadedUserIdRef.current === uid) {
        return;
      }
      loadDataForUser(uid, true);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadDataForUser]);

  const reloadAll = useCallback(async () => {
    if (userId) await loadDataForUser(userId, false);
  }, [userId, loadDataForUser]);

  const handleRefreshPrices = useCallback(async () => {
    setRefreshingPrices(true);
    try {
      const res = await refreshLivePrices();
      await reloadAll();
      return { updated: res.updated, failed: res.failed };
    } finally {
      setRefreshingPrices(false);
    }
  }, [reloadAll]);

  const toggleAssetFavorite = useCallback(async (assetId: string, nextFavorite: boolean) => {
    setAssets((prev) =>
      prev.map((a) => (a.id === assetId ? { ...a, is_favorite: nextFavorite } : a)),
    );
    await supabase.from('assets').update({ is_favorite: nextFavorite }).eq('id', assetId);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    loadedUserIdRef.current = null;
    setUserId(null);
  }, []);

  const defaultPaymentMethodId = useMemo(() => {
    const def =
      paymentMethods.find((p) => p.is_default && p.is_active) ??
      paymentMethods.find((p) => p.name.toLowerCase().includes('debito')) ??
      paymentMethods[0];
    return def?.id ?? null;
  }, [paymentMethods]);

  const positions = useMemo(
    () => computePortfolioPositions(assets, assetTransactions, assetPrices),
    [assets, assetTransactions, assetPrices],
  );

  const activePositions = useMemo(
    () =>
      positions
        .filter((p) => !p.isClosed)
        .sort((a, b) => {
          const favDiff = Number(Boolean(b.asset.is_favorite)) - Number(Boolean(a.asset.is_favorite));
          if (favDiff !== 0) return favDiff;
          return a.asset.name.localeCompare(b.asset.name, 'it');
        }),
    [positions],
  );

  const closedPositions = useMemo(
    () => positions.filter((p) => p.isClosed),
    [positions],
  );

  const housePositions = useMemo(
    () => activePositions.filter((p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === 'house'),
    [activePositions],
  );

  const longTermPositions = useMemo(
    () => activePositions.filter((p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === 'long_term'),
    [activePositions],
  );

  const totalLiquidity = useMemo(
    () => bankAccounts.reduce((acc, b) => acc + Number(b.current_balance), 0),
    [bankAccounts],
  );

  const houseBankTotal = useMemo(
    () =>
      bankAccounts
        .filter((b) => (b.goal_tag ?? b.bucket) === 'house')
        .reduce((acc, b) => acc + Number(b.current_balance), 0),
    [bankAccounts],
  );

  const operationalLiquidityTotal = totalLiquidity - houseBankTotal;

  const houseAssetsValue = useMemo(
    () => housePositions.reduce((acc, p) => acc + p.marketValueEur, 0),
    [housePositions],
  );

  const houseFundTotal = houseBankTotal + houseAssetsValue;

  const longTermValue = useMemo(
    () => longTermPositions.reduce((acc, p) => acc + p.marketValueEur, 0),
    [longTermPositions],
  );

  const longTermCost = useMemo(
    () => longTermPositions.reduce((acc, p) => acc + p.costBasisEur, 0),
    [longTermPositions],
  );

  const longTermPnl = longTermValue - longTermCost;
  const longTermPnlPct = longTermCost > 0 ? longTermPnl / longTermCost : 0;

  const houseAssetIds = useMemo(
    () => new Set(assets.filter((a) => (a.goal_tag ?? a.bucket ?? 'long_term') === 'house').map((a) => a.id)),
    [assets],
  );

  const housePacMonthly = useMemo(
    () =>
      pacPlans
        .filter((p) => p.is_active && houseAssetIds.has(p.asset_id))
        .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0),
    [pacPlans, houseAssetIds],
  );

  const longTermPacMonthly = useMemo(
    () =>
      pacPlans
        .filter((p) => p.is_active && !houseAssetIds.has(p.asset_id))
        .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0),
    [pacPlans, houseAssetIds],
  );

  const totalInvestmentsValue = useMemo(
    () => activePositions.reduce((acc, p) => acc + p.marketValueEur, 0),
    [activePositions],
  );

  const totalInvestmentsCost = useMemo(
    () => activePositions.reduce((acc, p) => acc + p.costBasisEur, 0),
    [activePositions],
  );

  const totalNetWorth = totalLiquidity + totalInvestmentsValue;
  const totalPortfolioPnl = totalInvestmentsValue - totalInvestmentsCost;
  const totalPortfolioPnlPct =
    totalInvestmentsCost + totalLiquidity > 0
      ? totalPortfolioPnl / (totalInvestmentsCost + totalLiquidity)
      : 0;
  const totalRealizedPnl = useMemo(
    () => positions.reduce((acc, p) => acc + p.realizedPnlEur, 0),
    [positions],
  );

  const lastPriceUpdate = useMemo(() => {
    if (assetPrices.length === 0) return null;
    return assetPrices.reduce((latest, p) => (p.updated_at > latest ? p.updated_at : latest), assetPrices[0].updated_at);
  }, [assetPrices]);

  return (
    <FinanceContext.Provider
      value={{
        loading,
        refreshingPrices,
        userId,
        selectedYear,
        setSelectedYear,
        settings,
        assetGoals,
        categories,
        subcategories,
        paymentMethods,
        defaultPaymentMethodId,
        expenses,
        recurringExpenses,
        incomes,
        bankAccounts,
        assets,
        assetTransactions,
        assetPrices,
        pacPlans,
        snapshots,
        positions,
        activePositions,
        closedPositions,
        housePositions,
        longTermPositions,
        totalLiquidity,
        houseBankTotal,
        operationalLiquidityTotal,
        houseAssetsValue,
        houseFundTotal,
        longTermValue,
        longTermCost,
        longTermPnl,
        longTermPnlPct,
        housePacMonthly,
        longTermPacMonthly,
        totalInvestmentsValue,
        totalInvestmentsCost,
        totalNetWorth,
        totalPortfolioPnl,
        totalPortfolioPnlPct,
        totalRealizedPnl,
        lastPriceUpdate,
        reloadAll,
        handleRefreshPrices,
        toggleAssetFavorite,
        signOut,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
