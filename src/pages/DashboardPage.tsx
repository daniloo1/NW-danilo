import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  PiggyBank,
  Star,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  computeMonthlyCashflow,
  computePortfolioPositions,
  estimateGoalTimeline,
  formatEur,
  formatMonthYearLabel,
  formatPct,
  mapAssetToMacroClass,
  MONTH_LABELS,
  SUPPORTED_YEARS,
  type GoalTimelineEstimate,
} from '../lib/financeMath';
import { estimateStrategyMetrics, getMacroClassColor } from '../lib/portfolioAdvisor';
import { refreshLivePrices, supabase } from '../lib/supabase';
import { LiquidSelect } from '../components/LiquidSelect';
import { EurAmount } from '../components/EurAmount';
import type { AssetPrice, Category } from '../types/finance';

export function DashboardPage() {
  const {
    userId,
    selectedYear,
    setSelectedYear,
    settings,
    assetGoals,
    categories,
    subcategories,
    expenses,
    incomes,
    bankAccounts,
    assets,
    assetTransactions,
    activePositions,
    pacPlans,
    snapshots,
    totalLiquidity,
    operationalLiquidityTotal,
    totalInvestmentsValue,
    totalNetWorth,
    totalPortfolioPnl,
    totalRealizedPnl,
    reloadAll,
    toggleAssetFavorite,
  } = useFinance();

  const now = new Date();
  const [pieMode, setPieMode] = useState<'goal' | 'asset'>('goal');
  const [catScope, setCatScope] = useState<'month' | 'year'>('year');
  const [portfolioFilter, setPortfolioFilter] = useState<string>('all');
  const [drillCategory, setDrillCategory] = useState<Category | null>(null);
  const [drillSubId, setDrillSubId] = useState<string>('ALL');
  const [dismissSnapReminder, setDismissSnapReminder] = useState(false);
  const [savingOneClickSnap, setSavingOneClickSnap] = useState(false);
  const [snapToast, setSnapToast] = useState<string | null>(null);
  const [activeTimelineInfoId, setActiveTimelineInfoId] = useState<string | null>(null);

  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthStr = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  // Active month scoped to selectedYear (so viewing 2027 shows 2027 stats, not 2026)
  const yearExpensesAll = useMemo(
    () => expenses.filter((e) => e.expense_date.startsWith(`${selectedYear}-`)),
    [expenses, selectedYear],
  );
  const scopedMonthStr = useMemo(() => {
    if (selectedYear === now.getFullYear()) return currentMonthStr;
    if (yearExpensesAll.length > 0) {
      const latestDate = yearExpensesAll.reduce(
        (max, e) => (e.expense_date > max ? e.expense_date : max),
        yearExpensesAll[0].expense_date,
      );
      return latestDate.slice(0, 7);
    }
    return `${selectedYear}-01`;
  }, [selectedYear, now, currentMonthStr, yearExpensesAll]);

  const scopedPrevMonthStr = useMemo(() => {
    const [y, m] = scopedMonthStr.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, [scopedMonthStr]);

  // End-of-month / missed-month 1-Click Snapshot Reminder
  const snapshotMonthsSet = useMemo(
    () => new Set(snapshots.map((s) => s.snapshot_month.slice(0, 7))),
    [snapshots],
  );
  const daysInCurrentMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = now.getDate();
  const reminderTargetMonth = useMemo(() => {
    if (dismissSnapReminder) return null;
    if (daysInCurrentMonth - dayOfMonth <= 2 && !snapshotMonthsSet.has(currentMonthStr)) {
      return currentMonthStr;
    }
    if (dayOfMonth <= 5 && !snapshotMonthsSet.has(prevMonthStr)) {
      return prevMonthStr;
    }
    return null;
  }, [dismissSnapReminder, daysInCurrentMonth, dayOfMonth, snapshotMonthsSet, currentMonthStr, prevMonthStr]);

  const handleOneClickSnapshot = async (targetMonth: string) => {
    if (!userId) return;
    setSavingOneClickSnap(true);
    try {
      await refreshLivePrices().catch(() => null);
      const { data: freshPrices } = await supabase.from('asset_prices').select('*');
      const computed = computePortfolioPositions(
        assets,
        assetTransactions,
        (freshPrices as AssetPrice[]) ?? [],
      ).filter((p) => !p.isClosed);

      const invVal = computed.reduce((a, p) => a + p.marketValueEur, 0);
      const invCost = computed.reduce((a, p) => a + p.costBasisEur, 0);
      const nw = totalLiquidity + invVal;
      const assetValues: Record<string, number> = {};
      const assetPricesMap: Record<string, number> = {};
      for (const pos of computed) {
        assetValues[pos.asset.name] = Number(pos.marketValueEur.toFixed(2));
        assetPricesMap[pos.asset.name] = Number(pos.livePriceEur.toFixed(4));
      }

      const { error } = await supabase.from('monthly_snapshots').upsert(
        {
          user_id: userId,
          snapshot_month: `${targetMonth}-01`,
          total_nw_eur: Number(nw.toFixed(2)),
          total_liquidity_eur: Number(totalLiquidity.toFixed(2)),
          total_investments_eur: Number(invVal.toFixed(2)),
          total_invested_cost_eur: Number(invCost.toFixed(2)),
          details_json: { asset_values: assetValues, asset_prices: assetPricesMap },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,snapshot_month' },
      );
      if (error) throw error;
      await reloadAll();
      setSnapToast(`Prezzi aggiornati e snapshot di ${formatMonthYearLabel(targetMonth)} salvato!`);
      setTimeout(() => setSnapToast(null), 4500);
    } finally {
      setSavingOneClickSnap(false);
    }
  };

  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const goalPct = nwGoal > 0 ? totalNetWorth / nwGoal : 0;

  // Average net salary & extra income for selected year (> 0)
  const salaryEntries = incomes.filter(
    (i) => i.year === selectedYear && i.entry_type === 'salary' && Number(i.amount) > 0,
  );
  const extraEntries = incomes.filter(
    (i) => i.year === selectedYear && i.entry_type === 'extra' && Number(i.amount) > 0,
  );
  const avgSalary =
    salaryEntries.length > 0
      ? salaryEntries.reduce((acc, i) => acc + Number(i.amount), 0) / salaryEntries.length
      : 0;
  const totalExtraYear = extraEntries.reduce((acc, i) => acc + Number(i.amount), 0);
  const avgMonthlyIncomeTotal = avgSalary + totalExtraYear / 12;

  const currentMonthExpenses = expenses.filter((e) => e.expense_date.startsWith(scopedMonthStr));
  const currentMonthSpend = currentMonthExpenses.reduce((acc, e) => acc + Number(e.amount), 0);
  const prevMonthSpend = expenses
    .filter((e) => e.expense_date.startsWith(scopedPrevMonthStr))
    .reduce((acc, e) => acc + Number(e.amount), 0);

  // Real annual monthly average spending (prevents inflated saving rate on day 1-10 of the month)
  const activeExpenseMonthsCount = Math.max(
    1,
    new Set(yearExpensesAll.map((e) => e.expense_date.slice(0, 7))).size,
  );
  const yearTotalExpenses = yearExpensesAll.reduce((acc, e) => acc + Number(e.amount), 0);
  const avgMonthlyExpensesReal = yearExpensesAll.length > 0 ? yearTotalExpenses / activeExpenseMonthsCount : 0;

  const avgMonthlySavingReal = avgMonthlyIncomeTotal - avgMonthlyExpensesReal;
  const avgSavingRateReal = avgMonthlyIncomeTotal > 0 ? avgMonthlySavingReal / avgMonthlyIncomeTotal : 0;
  const currentMonthSaving = avgSalary - currentMonthSpend;
  const spendDeltaPrev = currentMonthSpend - prevMonthSpend;

  // Historical monthly NW growth rate across snapshots (for transparent comparison in info banner)
  const historicalMonthlyNwDelta = useMemo(() => {
    if (snapshots.length < 2) return null;
    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];
    const [y1, m1] = first.snapshot_month.split('-').map(Number);
    const [y2, m2] = last.snapshot_month.split('-').map(Number);
    const monthsDiff = (y2 - y1) * 12 + (m2 - m1);
    if (monthsDiff <= 0) return null;
    return (Number(last.total_nw_eur) - Number(first.total_nw_eur)) / monthsDiff;
  }, [snapshots]);

  // Category breakdown (month or full selectedYear, clickable for subcategory drill-down)
  const categoryBreakdown = useMemo(() => {
    const yearPrefix = `${selectedYear}-`;
    const yearExpenses = expenses.filter((e) => e.expense_date.startsWith(yearPrefix));
    const yearTotal = yearExpenses.reduce((acc, e) => acc + Number(e.amount), 0);
    const activeMonths = Math.max(
      1,
      new Set(yearExpenses.map((e) => e.expense_date.slice(0, 7))).size,
    );

    return categories
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((cat) => {
        const monthAmt = currentMonthExpenses
          .filter((e) => e.category_id === cat.id)
          .reduce((acc, e) => acc + Number(e.amount), 0);
        const yearAmt = yearExpenses
          .filter((e) => e.category_id === cat.id)
          .reduce((acc, e) => acc + Number(e.amount), 0);
        const avgMonthly = yearAmt / activeMonths;
        const displayAmt = catScope === 'month' ? monthAmt : yearAmt;
        const denom = catScope === 'month' ? currentMonthSpend : yearTotal;
        return {
          category: cat,
          monthAmt,
          yearAmt,
          displayAmt,
          avgMonthly,
          share: denom > 0 ? displayAmt / denom : 0,
        };
      })
      .sort((a, b) => b.displayAmt - a.displayAmt);
  }, [categories, currentMonthExpenses, currentMonthSpend, expenses, selectedYear, catScope]);

  // Drill-down computation when a category is clicked
  const drillData = useMemo(() => {
    if (!drillCategory) return null;
    const yearPrefix = `${selectedYear}-`;
    const catExpenses = expenses
      .filter((e) => e.category_id === drillCategory.id && e.expense_date.startsWith(yearPrefix))
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
    const catTotal = catExpenses.reduce((acc, e) => acc + Number(e.amount), 0);

    const subMap = new Map(subcategories.map((s) => [s.id, s]));
    const subTotals = new Map<string, { id: string; name: string; total: number; count: number }>();
    for (const e of catExpenses) {
      const sid = e.subcategory_id ?? '__none__';
      const sname = e.subcategory_id ? subMap.get(e.subcategory_id)?.name ?? 'Altro' : '(Senza sottocategoria)';
      const cur = subTotals.get(sid) ?? { id: sid, name: sname, total: 0, count: 0 };
      cur.total += Number(e.amount);
      cur.count += 1;
      subTotals.set(sid, cur);
    }
    const subRows = Array.from(subTotals.values()).sort((a, b) => b.total - a.total);

    const monthlySeries = MONTH_LABELS.map((label, idx) => {
      const mStr = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const amt = catExpenses
        .filter((e) => e.expense_date.startsWith(mStr) && (drillSubId === 'ALL' || (e.subcategory_id ?? '__none__') === drillSubId))
        .reduce((acc, e) => acc + Number(e.amount), 0);
      return { month: label, amount: Number(amt.toFixed(2)) };
    });

    const filteredList = catExpenses.filter(
      (e) => drillSubId === 'ALL' || (e.subcategory_id ?? '__none__') === drillSubId,
    );

    return { catTotal, subRows, monthlySeries, filteredList, subMap };
  }, [drillCategory, drillSubId, expenses, selectedYear, subcategories]);

  // Cashflow table for selectedYear
  const cashflowRows = useMemo(
    () => computeMonthlyCashflow(incomes, expenses, assetTransactions, snapshots, selectedYear),
    [incomes, expenses, assetTransactions, snapshots, selectedYear],
  );

  const ytdTotals = useMemo(
    () =>
      cashflowRows.reduce(
        (acc, r) => ({
          income: acc.income + r.totalIncome,
          expenses: acc.expenses + r.expenses,
          net: acc.net + r.netCashflow,
          invested: acc.invested + r.invested,
          after: acc.after + r.afterInvestments,
        }),
        { income: 0, expenses: 0, net: 0, invested: 0, after: 0 },
      ),
    [cashflowRows],
  );

  // NW Trend chart data (snapshots + Oggi)
  const nwTrendData = useMemo(() => {
    const pts = snapshots.map((s) => ({
      label: formatMonthYearLabel(s.snapshot_month),
      nw: Number(s.total_nw_eur),
      investments: Number(s.total_investments_eur),
    }));
    pts.push({
      label: 'Oggi',
      nw: Number(totalNetWorth.toFixed(2)),
      investments: Number(totalInvestmentsValue.toFixed(2)),
    });
    return pts;
  }, [snapshots, totalNetWorth, totalInvestmentsValue]);

  const goalMap = useMemo(
    () => new Map(assetGoals.map((g) => [g.slug, g])),
    [assetGoals],
  );

  // Allocation Pie Data
  const allocationData = useMemo(() => {
    if (pieMode === 'goal') {
      const grouped = new Map<string, { name: string; value: number; color: string }>();
      for (const g of assetGoals) {
        grouped.set(g.slug, { name: g.label, value: 0, color: g.color });
      }
      for (const pos of activePositions) {
        const slug = pos.asset.goal_tag ?? pos.asset.bucket ?? 'long_term';
        const g = goalMap.get(slug);
        const cur = grouped.get(slug) ?? { name: g?.label ?? slug, value: 0, color: g?.color ?? '#10b981' };
        cur.value += pos.marketValueEur;
        grouped.set(slug, cur);
      }
      let unallocatedLiq = 0;
      for (const b of bankAccounts) {
        const slug = b.goal_tag ?? b.bucket ?? 'liquidity';
        if (slug === 'liquidity') {
          unallocatedLiq += Number(b.current_balance);
        } else {
          const g = goalMap.get(slug);
          const cur = grouped.get(slug) ?? { name: g?.label ?? slug, value: 0, color: g?.color ?? '#0ea5e9' };
          cur.value += Number(b.current_balance);
          grouped.set(slug, cur);
        }
      }
      const list = Array.from(grouped.values()).map((x) => ({
        ...x,
        value: Number(x.value.toFixed(2)),
      }));
      if (unallocatedLiq > 0) {
        list.push({ name: 'Liquidità Operativa', value: Number(unallocatedLiq.toFixed(2)), color: '#6366f1' });
      }
      return list.filter((x) => x.value > 0);
    }
    const list = [
      { name: 'Liquidità Conti', value: Number(totalLiquidity.toFixed(2)), color: getMacroClassColor('Liquidità') },
      ...activePositions.map((p) => ({
        name: p.asset.name,
        value: Number(p.marketValueEur.toFixed(2)),
        color: getMacroClassColor(mapAssetToMacroClass(p.asset.asset_type, p.asset.name)),
      })),
    ].filter((x) => x.value > 0);
    return list;
  }, [pieMode, assetGoals, goalMap, activePositions, bankAccounts, totalLiquidity]);

  const displayedPositions = useMemo(() => {
    if (portfolioFilter === 'all') return activePositions;
    return activePositions.filter(
      (p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === portfolioFilter,
    );
  }, [activePositions, portfolioFilter]);

  // Focus operativo rules
  const totalPacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);
  const liqRatio = totalNetWorth > 0 ? totalLiquidity / totalNetWorth : 0;

  // Weighted expected annual return for Total NW from user's active strategy (investments) + 1% (liquidity)
  const nwStrategyExpectedReturnPct = useMemo(() => {
    const savedMacro =
      settings?.target_allocation_json?.strategiesByScope?.total?.macroTargets ??
      settings?.target_allocation_json?.macroTargets;
    const invReturn =
      savedMacro && Object.values(savedMacro).some((v) => Number(v) > 0)
        ? estimateStrategyMetrics(savedMacro).expectedReturnPct
        : 5.5;
    if (totalNetWorth <= 0) return invReturn;
    const invWeight = Math.min(1, Math.max(0, totalInvestmentsValue / totalNetWorth));
    const liqWeight = 1 - invWeight;
    return Number((invWeight * invReturn + liqWeight * 1.0).toFixed(2));
  }, [settings, totalNetWorth, totalInvestmentsValue]);

  const nwMonthlyPaceUsed =
    avgMonthlySavingReal > 0 ? avgMonthlySavingReal : totalPacMonthly > 0 ? totalPacMonthly : 0;
  const nwMonthlyPaceSource =
    avgMonthlySavingReal > 0
      ? `Risparmio medio reale ${selectedYear}`
      : totalPacMonthly > 0
      ? 'Flusso PAC mensile attivo'
      : 'Nessun risparmio mensile rilevato';

  const nwTimeline: GoalTimelineEstimate = useMemo(
    () =>
      estimateGoalTimeline({
        currentEur: totalNetWorth,
        targetEur: nwGoal,
        monthlyContributionEur: nwMonthlyPaceUsed,
        expectedAnnualReturnPct: nwStrategyExpectedReturnPct,
      }),
    [totalNetWorth, nwGoal, nwMonthlyPaceUsed, nwStrategyExpectedReturnPct],
  );

  const dynamicGoalCards = useMemo(() => {
    const goals =
      assetGoals.length > 0
        ? assetGoals
        : [
            { id: 'lt', user_id: '', slug: 'long_term', label: 'Long-Term', color: '#30D158', target_eur: null, sort_order: 0 },
            { id: 'hs', user_id: '', slug: 'house', label: 'Fondo Casa', color: '#38bdf8', target_eur: settings?.house_goal_eur ?? 35000, sort_order: 1 },
          ];
    return goals.map((g) => {
      const taggedPos = activePositions.filter(
        (p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === g.slug,
      );
      const taggedBanks = bankAccounts.filter((b) => (b.goal_tag ?? b.bucket) === g.slug);
      const assetsVal = taggedPos.reduce((a, p) => a + p.marketValueEur, 0);
      const banksVal = taggedBanks.reduce((a, b) => a + Number(b.current_balance), 0);
      const totalVal = assetsVal + banksVal;
      const costVal = taggedPos.reduce((a, p) => a + p.costBasisEur, 0);
      const pnlEur = assetsVal - costVal;
      const pnlPct = costVal > 0 ? pnlEur / costVal : 0;
      const posIds = new Set(taggedPos.map((p) => p.asset.id));
      const pacMonthly = pacPlans
        .filter((plan) => plan.is_active && posIds.has(plan.asset_id))
        .reduce((a, plan) => a + Number(plan.monthly_amount_eur), 0);
      const targetEur =
        g.target_eur !== null && Number(g.target_eur) > 0
          ? Number(g.target_eur)
          : g.slug === 'house' && (settings?.house_goal_eur ?? 0) > 0
          ? Number(settings?.house_goal_eur)
          : null;
      const progressPct = targetEur ? totalVal / targetEur : null;

      const scopeSavedMacro =
        settings?.target_allocation_json?.strategiesByScope?.[g.slug]?.macroTargets;
      const projReturnPct =
        scopeSavedMacro && Object.values(scopeSavedMacro).some((v) => Number(v) > 0)
          ? Number(estimateStrategyMetrics(scopeSavedMacro).expectedReturnPct.toFixed(1))
          : g.slug === 'house'
          ? 2.8
          : g.slug === 'long_term'
          ? 6.5
          : 5.0;

      const timeline =
        targetEur && targetEur > 0
          ? estimateGoalTimeline({
              currentEur: totalVal,
              targetEur,
              monthlyContributionEur: pacMonthly,
              expectedAnnualReturnPct: projReturnPct,
            })
          : null;

      return {
        goal: g,
        assetsVal,
        banksVal,
        totalVal,
        pnlEur,
        pnlPct,
        pacMonthly,
        targetEur,
        progressPct,
        projReturnPct,
        timeline,
      };
    });
  }, [assetGoals, activePositions, bankAccounts, pacPlans, settings]);

  const activeTimelineBanner = useMemo(() => {
    if (!activeTimelineInfoId) return null;
    if (activeTimelineInfoId === 'nw') {
      return {
        id: 'nw',
        title: 'Come stimiamo il raggiungimento del Patrimonio Netto',
        accent: '#e4e4e7',
        timeline: nwTimeline,
        paceSource: nwMonthlyPaceSource,
        returnSource: `Rendimento composto ponderato (${nwStrategyExpectedReturnPct.toFixed(1)}%/anno tra strategia investimenti e liquidità 1%)`,
        extraNotes: [
          `Entrate medie ${selectedYear}: ${formatEur(avgMonthlyIncomeTotal, 0)}/m (stipendio ${formatEur(avgSalary, 0)}/m${totalExtraYear > 0 ? ` + extra ${formatEur(totalExtraYear / 12, 0)}/m` : ''})`,
          `Spese medie reali ${selectedYear}: ${formatEur(avgMonthlyExpensesReal, 0)}/m su ${activeExpenseMonthsCount} mesi attivi`,
          `Flusso PAC programmato: ${formatEur(totalPacMonthly, 0)}/m${historicalMonthlyNwDelta !== null ? ` • Crescita media storica snapshot: ${historicalMonthlyNwDelta >= 0 ? '+' : ''}${formatEur(historicalMonthlyNwDelta, 0)}/m` : ''}`,
        ],
      };
    }
    const card = dynamicGoalCards.find((c) => c.goal.id === activeTimelineInfoId);
    if (!card || !card.timeline) return null;
    return {
      id: card.goal.id,
      title: `Come stimiamo il target "${card.goal.label}"`,
      accent: card.goal.color,
      timeline: card.timeline,
      paceSource:
        card.pacMonthly > 0
          ? `PAC mensile attivo dedicato a ${card.goal.label}`
          : `Nessun PAC attivo collegato a ${card.goal.label}`,
      returnSource: `Rendimento composto stimato ~${card.projReturnPct.toFixed(1)}%/anno (dalla strategia del progetto)`,
      extraNotes: [
        `Capitale attuale in ${card.goal.label}: ${formatEur(card.totalVal, 0)} (Asset ${formatEur(card.assetsVal, 0)} + Conti ${formatEur(card.banksVal, 0)})`,
        `Versamento PAC mensile sul progetto: ${formatEur(card.pacMonthly, 0)}/mese`,
      ],
    };
  }, [
    activeTimelineInfoId,
    nwTimeline,
    nwMonthlyPaceSource,
    nwStrategyExpectedReturnPct,
    selectedYear,
    avgMonthlyIncomeTotal,
    avgSalary,
    totalExtraYear,
    avgMonthlyExpensesReal,
    activeExpenseMonthsCount,
    totalPacMonthly,
    historicalMonthlyNwDelta,
    dynamicGoalCards,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-row items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">Dashboard Patrimonio</h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Panoramica aggiornata al {now.toLocaleDateString('it-IT', { dateStyle: 'long' })}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <label className="hidden sm:inline text-xs text-zinc-400">Anno:</label>
          <LiquidSelect
            value={String(selectedYear)}
            onChange={(val) => setSelectedYear(Number(val))}
            alignMenu="right"
            size="xs"
            className="w-24"
            options={SUPPORTED_YEARS.map((y) => ({ value: String(y), label: String(y) }))}
          />
        </div>
      </div>

      {/* End-of-Month 1-Click Snapshot Reminder */}
      {snapToast && (
        <div className="rounded-2xl bg-[#30D158]/15 border border-[#30D158]/35 px-4 py-3 text-xs sm:text-sm text-[#30D158] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#30D158] shrink-0" />
          <span>{snapToast}</span>
        </div>
      )}

      {reminderTargetMonth && (
        <div className="lg-card !border-white/20 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-white/[0.08] border border-white/15 flex items-center justify-center text-white shrink-0">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">
                Promemoria Snapshot —{' '}
                <span className="capitalize">{formatMonthYearLabel(reminderTargetMonth)}</span>
              </div>
              <div className="text-xs text-zinc-400">
                Aggiorna i prezzi live e congela il Patrimonio Netto di fine mese in un click
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingOneClickSnap}
              onClick={() => handleOneClickSnapshot(reminderTargetMonth)}
              className="lg-btn lg-btn-primary h-9 px-3.5 text-xs"
            >
              <Camera className="h-3.5 w-3.5" />
              {savingOneClickSnap ? 'Salvataggio...' : 'Aggiorna Prezzi & Salva'}
            </button>
            <button
              type="button"
              onClick={() => setDismissSnapReminder(true)}
              className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
              title="Nascondi"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Top Dynamic Primary KPIs — Patrimonio Netto + User Project Categories + Liquidità Operativa */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="lg-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>Patrimonio Netto</span>
              <Target className="h-4 w-4 text-zinc-300" />
            </div>
            <div className="mt-2 flex items-end justify-between gap-2">
              <div className="text-2xl font-bold text-white">
                <EurAmount value={totalNetWorth} />
              </div>
              {nwTrendData.length > 1 && (
                <div className="w-20 h-9 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={nwTrendData}>
                      <Area
                        type="monotone"
                        dataKey="nw"
                        stroke="#e4e4e7"
                        strokeWidth={1.75}
                        fill="rgba(228, 228, 231, 0.12)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="flex justify-between items-center gap-2 text-[11px] text-zinc-400 lg-num">
              <span>{(goalPct * 100).toFixed(1)}% obiettivo</span>
              <span className="privacy-blur">{formatEur(nwGoal, 0)}</span>
            </div>
            <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-zinc-200 rounded-full transition-all"
                style={{ width: `${Math.min(100, goalPct * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-zinc-300 lg-num truncate">
                <Clock className="h-3 w-3 text-[#30D158] shrink-0" />
                {nwTimeline.status === 'reached' ? (
                  <strong className="text-[#30D158]">Obiettivo raggiunto!</strong>
                ) : nwTimeline.status === 'achievable' && nwTimeline.durationLabel ? (
                  <>
                    <strong className="text-white">{nwTimeline.durationLabel}</strong>
                    <span className="text-zinc-500">• {nwTimeline.estimatedDateLabel}</span>
                  </>
                ) : (
                  <span className="text-zinc-500">Tempistica N/D (inserisci entrate/PAC)</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setActiveTimelineInfoId((cur) => (cur === 'nw' ? null : 'nw'))}
                title="Scopri su quali statistiche si basa questa stima"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-medium border transition cursor-pointer shrink-0 ${
                  activeTimelineInfoId === 'nw'
                    ? 'bg-white/15 border-white/30 text-white'
                    : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/20'
                }`}
              >
                <Info className="h-3 w-3" />
                Info
              </button>
            </div>
          </div>
        </div>

        {dynamicGoalCards.map((card) => (
          <div key={card.goal.id} className="lg-card p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: card.goal.color }}
                  />
                  <span className="truncate">{card.goal.label}</span>
                </span>
                <span className="text-[11px] lg-num text-zinc-500">
                  {totalNetWorth > 0 ? `${((card.totalVal / totalNetWorth) * 100).toFixed(1)}% NW` : ''}
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-white">
                <EurAmount value={card.totalVal} />
              </div>
              {card.banksVal > 0 && card.assetsVal > 0 && (
                <div className="mt-1 text-[11px] text-zinc-500 lg-num privacy-blur">
                  Conti {formatEur(card.banksVal, 0)} + Asset {formatEur(card.assetsVal, 0)}
                </div>
              )}
            </div>

            {card.targetEur && card.progressPct !== null ? (
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between text-[11px] text-zinc-400 lg-num">
                  <span>
                    {(card.progressPct * 100).toFixed(1)}% su{' '}
                    <span className="privacy-blur">{formatEur(card.targetEur, 0)}</span>
                  </span>
                  {card.timeline?.status === 'achievable' && card.timeline.durationLabel && (
                    <span className="font-medium" style={{ color: card.goal.color }}>
                      {card.timeline.durationLabel}
                    </span>
                  )}
                </div>
                <div className="h-1 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, card.progressPct * 100)}%`,
                      backgroundColor: card.goal.color,
                    }}
                  />
                </div>
                {card.timeline && (
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                    <span className="text-zinc-500 lg-num truncate">
                      {card.timeline.status === 'reached'
                        ? 'Target raggiunto!'
                        : card.timeline.estimatedDateLabel
                        ? `Stima: ${card.timeline.estimatedDateLabel}`
                        : 'Aggiungi un PAC per la stima'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTimelineInfoId((cur) => (cur === card.goal.id ? null : card.goal.id))
                      }
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-medium border transition cursor-pointer shrink-0 ${
                        activeTimelineInfoId === card.goal.id
                          ? 'bg-white/15 border-white/30 text-white'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/20'
                      }`}
                    >
                      <Info className="h-3 w-3" />
                      Info
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-3 flex items-center justify-between text-xs lg-num">
                <span
                  className={
                    card.pnlEur >= 0
                      ? 'text-[#30D158] font-semibold'
                      : 'text-[#FF453A] font-semibold'
                  }
                >
                  <span className="privacy-blur">
                    {card.pnlEur >= 0 ? '+' : ''}
                    {formatEur(card.pnlEur)}
                  </span>{' '}
                  ({formatPct(card.pnlPct)})
                </span>
                {card.pacMonthly > 0 && (
                  <span className="text-zinc-400 privacy-blur">
                    {formatEur(card.pacMonthly, 0)}/m PAC
                  </span>
                )}
              </div>
            )}
          </div>
        ))}

        <div className="lg-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
              <span>Liquidità Operativa</span>
              {totalPortfolioPnl >= 0 ? (
                <ArrowUpRight className="h-4 w-4 text-[#30D158]" />
              ) : (
                <ArrowDownRight className="h-4 w-4 text-[#FF453A]" />
              )}
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              <EurAmount value={operationalLiquidityTotal} />
            </div>
          </div>
          <div className="mt-3 space-y-0.5">
            <div className="text-xs text-zinc-400 flex items-center justify-between lg-num">
              <span className="privacy-blur">Tot. conti: {formatEur(totalLiquidity, 0)}</span>
              <span className={totalPortfolioPnl >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'}>
                P&amp;L:{' '}
                <span className="privacy-blur">
                  {totalPortfolioPnl >= 0 ? '+' : ''}
                  {formatEur(totalPortfolioPnl, 0)}
                </span>
              </span>
            </div>
            {totalRealizedPnl !== 0 && (
              <div className="text-[11px] text-zinc-500 lg-num privacy-blur">
                Realizzato: {formatEur(totalRealizedPnl)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Expandable Transparent Timeline Info Banner */}
      {activeTimelineBanner && (
        <div
          className="lg-card p-4 sm:p-5 space-y-3 lg-animate-pop"
          style={{ borderColor: `${activeTimelineBanner.accent}45` }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className="h-8 w-8 rounded-xl flex items-center justify-center border shrink-0"
                style={{
                  backgroundColor: `${activeTimelineBanner.accent}18`,
                  borderColor: `${activeTimelineBanner.accent}40`,
                  color: activeTimelineBanner.accent,
                }}
              >
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {activeTimelineBanner.title}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Calcolo trasparente basato sulle tue statistiche reali dell&apos;anno {selectedYear} e sull&apos;interesse composto
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTimelineInfoId(null)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              aria-label="Chiudi spiegazione"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="lg-card-nested p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Quanto manca al target
              </div>
              <div className="text-sm font-bold text-white lg-num privacy-blur">
                {formatEur(activeTimelineBanner.timeline.remainingEur, 0)}
              </div>
              <div className="text-[11px] text-zinc-500 lg-num privacy-blur">
                Da {formatEur(activeTimelineBanner.timeline.currentEur, 0)} a{' '}
                {formatEur(activeTimelineBanner.timeline.targetEur, 0)}
              </div>
            </div>

            <div className="lg-card-nested p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Ritmo mensile usato
              </div>
              <div className="text-sm font-bold text-[#30D158] lg-num privacy-blur">
                +{formatEur(activeTimelineBanner.timeline.monthlyContributionEur, 0)}/mese
              </div>
              <div className="text-[11px] text-zinc-500">{activeTimelineBanner.paceSource}</div>
            </div>

            <div className="lg-card-nested p-3 space-y-0.5">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                Effetto interesse composto
              </div>
              <div className="text-sm font-bold text-white lg-num">
                {activeTimelineBanner.timeline.status === 'achievable'
                  ? `${activeTimelineBanner.timeline.durationLabel} (${activeTimelineBanner.timeline.estimatedDateLabel})`
                  : activeTimelineBanner.timeline.status === 'reached'
                  ? 'Già raggiunto!'
                  : 'Non stimabile'}
              </div>
              <div className="text-[11px] text-zinc-400 lg-num">
                {activeTimelineBanner.timeline.monthsSavedByCompounding > 0 &&
                activeTimelineBanner.timeline.monthsLinearNoReturn !== null ? (
                  <>
                    Solo risparmio: ~{(activeTimelineBanner.timeline.monthsLinearNoReturn / 12).toFixed(1)}a •{' '}
                    <span className="text-[#30D158] font-medium">
                      risparmi {activeTimelineBanner.timeline.monthsSavedByCompounding} mesi
                    </span>
                  </>
                ) : (
                  activeTimelineBanner.returnSource
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-black/25 border border-white/[0.06] px-3.5 py-2.5 text-[11px] text-zinc-300 space-y-1">
            <div className="font-semibold text-zinc-200">{activeTimelineBanner.returnSource}</div>
            {activeTimelineBanner.extraNotes.map((line, idx) => (
              <div key={idx} className="text-zinc-400 privacy-blur">
                • {line}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Secondary Monthly KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="lg-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-zinc-400">Stipendio medio ({selectedYear})</div>
            <div className="text-lg font-bold text-white mt-0.5">
              <EurAmount value={avgSalary} />
            </div>
            <div className="text-[11px] text-zinc-500">Su {salaryEntries.length} mesi inseriti</div>
          </div>
          <Wallet className="h-7 w-7 text-zinc-700" />
        </div>

        <div className="lg-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-zinc-400">Spese mese corrente</div>
            <div className="text-lg font-bold text-white mt-0.5">
              <EurAmount value={currentMonthSpend} />
            </div>
            <div className="text-[11px] text-zinc-400 lg-num privacy-blur">
              {spendDeltaPrev >= 0 ? `+${formatEur(spendDeltaPrev)}` : formatEur(spendDeltaPrev)} vs mese scorso
            </div>
          </div>
          <div className="text-xs font-medium px-2.5 py-1 rounded-full bg-white/[0.06] text-zinc-300 lg-num">
            {currentMonthExpenses.length} mov.
          </div>
        </div>

        <div className="lg-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-zinc-400">Risparmio medio mensile ({selectedYear})</div>
            <div
              className={`text-lg font-bold mt-0.5 ${
                avgMonthlySavingReal >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
              }`}
            >
              <EurAmount
                value={avgMonthlySavingReal}
                decimalClassName="text-[0.68em] opacity-75 font-medium"
              />
            </div>
            <div className="text-[11px] text-zinc-400 lg-num privacy-blur">
              {(avgSavingRateReal * 100).toFixed(1)}% saving rate • mese attuale{' '}
              {currentMonthSaving >= 0 ? '+' : ''}
              {formatEur(currentMonthSaving, 0)}
            </div>
          </div>
          <PiggyBank className="h-7 w-7 text-zinc-700" />
        </div>
      </div>

      {/* Charts Row: NW Trend + Asset Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 lg-card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Trend Patrimonio Netto</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={nwTrendData} margin={{ top: 8, right: 20, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#e4e4e7" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#e4e4e7" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="label" stroke="#71717a" fontSize={11} interval="preserveStartEnd" tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#16161b',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: '14px',
                    color: '#f4f4f5',
                    boxShadow: '0 16px 32px rgba(0,0,0,0.6)',
                  }}
                  itemStyle={{ color: '#f4f4f5' }}
                  labelStyle={{ color: '#a1a1aa' }}
                  formatter={(val: number) => formatEur(val)}
                />
                <Legend
                  verticalAlign="bottom"
                  height={28}
                  iconType="circle"
                  wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                />
                <Area
                  type="monotone"
                  dataKey="nw"
                  name="Patrimonio Netto"
                  stroke="#e4e4e7"
                  strokeWidth={2.25}
                  fill="url(#nwGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="investments"
                  name="Investimenti"
                  stroke="#30D158"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg-card p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="text-sm font-semibold text-white">Asset Allocation</h2>
            <div className="lg-segmented shrink-0">
              <button
                type="button"
                onClick={() => setPieMode('goal')}
                className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                  pieMode === 'goal' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Obiettivi
              </button>
              <button
                type="button"
                onClick={() => setPieMode('asset')}
                className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                  pieMode === 'asset' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Asset
              </button>
            </div>
          </div>
          <div className="relative h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={allocationData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={62}
                  outerRadius={88}
                  paddingAngle={2.5}
                  stroke="rgba(6, 9, 19, 0.7)"
                  strokeWidth={2}
                >
                  {allocationData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#131829',
                    borderColor: 'rgba(255,255,255,0.16)',
                    borderRadius: '14px',
                    color: '#f8fafc',
                    boxShadow: '0 16px 32px rgba(0,0,0,0.6)',
                  }}
                  itemStyle={{ color: '#f8fafc', fontSize: '12px', fontWeight: 600 }}
                  labelStyle={{ color: '#94a3b8', fontSize: '11px' }}
                  formatter={(val: number, name: string) => [
                    `${formatEur(val)} (${
                      totalNetWorth > 0 ? ((val / totalNetWorth) * 100).toFixed(1) : '0.0'
                    }%)`,
                    name,
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-medium">
                Patrimonio
              </span>
              <span className="text-sm font-bold text-white lg-num privacy-blur mt-0.5">
                {formatEur(totalNetWorth, 0)}
              </span>
            </div>
          </div>
          <div className="mt-2 space-y-1.5 max-h-28 overflow-y-auto pr-1">
            {allocationData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 truncate">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-zinc-300 truncate">{item.name}</span>
                </div>
                <span className="text-zinc-400 lg-num">
                  {totalNetWorth > 0 ? ((item.value / totalNetWorth) * 100).toFixed(1) : '0.0'}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Middle Row: Expenses by Category (clickable drill-down) + Portfolio Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg-card p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-white">
              Spese per Categoria
            </h2>
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => setCatScope('month')}
                className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                  catScope === 'month' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Mese
              </button>
              <button
                type="button"
                onClick={() => setCatScope('year')}
                className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                  catScope === 'year' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Anno {selectedYear}
              </button>
            </div>
          </div>
          <p className="text-[11px] text-zinc-400 mb-3">
            Tocca una categoria per vedere il dettaglio sottocategorie
          </p>
          <div className="space-y-2.5">
            {categoryBreakdown.map(({ category, displayAmt, avgMonthly, share }) => (
              <button
                key={category.id}
                type="button"
                onClick={() => {
                  setDrillCategory(category);
                  setDrillSubId('ALL');
                }}
                className="w-full text-left space-y-1 rounded-xl p-1.5 -mx-1.5 hover:bg-white/[0.05] transition cursor-pointer group"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200 flex items-center gap-1.5">
                    {category.name}
                    <ChevronRight className="h-3 w-3 text-zinc-500 group-hover:text-white transition" />
                  </span>
                  <div className="flex items-center gap-2 lg-num">
                    <span className="text-zinc-500 text-[11px] privacy-blur">
                      (media {formatEur(avgMonthly, 0)}/m)
                    </span>
                    <span className="font-semibold text-white privacy-blur">{formatEur(displayAmt)}</span>
                  </div>
                </div>
                <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, share * 100)}%`,
                      backgroundColor: category.color,
                    }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Portfolio Summary Table */}
        <div className="lg:col-span-2 lg-card p-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold text-white">Portafoglio: Valore, P&amp;L e Peso</h2>
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => setPortfolioFilter('all')}
                className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                  portfolioFilter === 'all' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Tutti ({activePositions.length})
              </button>
              {assetGoals.map((g) => (
                <button
                  key={g.slug}
                  type="button"
                  onClick={() => setPortfolioFilter(g.slug)}
                  className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                    portfolioFilter === g.slug ? 'lg-segmented-btn-active' : ''
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          {/* Mobile Portfolio Summary Cards */}
          <div className="space-y-2 md:hidden">
            {displayedPositions.map((pos) => {
              const gSlug = pos.asset.goal_tag ?? pos.asset.bucket ?? 'long_term';
              const gInfo = goalMap.get(gSlug);
              return (
                <div key={pos.asset.id} className="lg-card-nested p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleAssetFavorite(pos.asset.id, !pos.asset.is_favorite)}
                      className="shrink-0 cursor-pointer"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          pos.asset.is_favorite ? 'fill-amber-400 text-amber-400' : 'text-zinc-600'
                        }`}
                      />
                    </button>
                    <div className="min-w-0">
                      <div className="font-medium text-white text-xs truncate">{pos.asset.name}</div>
                      <div className="text-[10px] text-zinc-400 flex items-center gap-1.5">
                        <span style={{ color: gInfo?.color ?? '#30D158' }}>
                          {gInfo?.label ?? gSlug}
                        </span>
                        <span>•</span>
                        <span className="lg-num">
                          {totalNetWorth > 0 ? `${((pos.marketValueEur / totalNetWorth) * 100).toFixed(1)}%` : '0.0%'} NW
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 lg-num">
                    <div className="text-xs font-semibold text-white privacy-blur">
                      {formatEur(pos.marketValueEur)}
                    </div>
                    <div
                      className={`text-[10px] font-medium ${
                        pos.unrealizedPnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      {formatPct(pos.unrealizedPnlPct)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="lg-table text-xs">
              <thead>
                <tr>
                  <th className="pb-2.5 font-medium">Asset</th>
                  <th className="pb-2.5 font-medium text-right">Valore</th>
                  <th className="pb-2.5 font-medium text-right">Costo</th>
                  <th className="pb-2.5 font-medium text-right">P&amp;L €</th>
                  <th className="pb-2.5 font-medium text-right">P&amp;L %</th>
                  <th className="pb-2.5 font-medium text-right">Peso NW</th>
                  <th className="pb-2.5 font-medium text-right">Prezzo</th>
                </tr>
              </thead>
              <tbody>
                {displayedPositions.map((pos) => {
                  const gSlug = pos.asset.goal_tag ?? pos.asset.bucket ?? 'long_term';
                  const gInfo = goalMap.get(gSlug);
                  return (
                  <tr key={pos.asset.id}>
                    <td className="py-2.5 pr-3 font-medium text-zinc-100">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleAssetFavorite(pos.asset.id, !pos.asset.is_favorite)}
                          title={pos.asset.is_favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
                          className="shrink-0 cursor-pointer transition hover:scale-110"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              pos.asset.is_favorite
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-zinc-600 hover:text-amber-300'
                            }`}
                          />
                        </button>
                        <span>{pos.asset.name}</span>
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            color: gInfo?.color ?? '#30D158',
                            backgroundColor: `${gInfo?.color ?? '#30D158'}18`,
                          }}
                        >
                          {gInfo?.label ?? gSlug}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right lg-num privacy-blur font-medium text-white">
                      {formatEur(pos.marketValueEur)}
                    </td>
                    <td className="py-2.5 text-right lg-num privacy-blur text-zinc-400">
                      {formatEur(pos.costBasisEur)}
                    </td>
                    <td
                      className={`py-2.5 text-right lg-num privacy-blur ${
                        pos.unrealizedPnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      {pos.unrealizedPnlEur >= 0 ? '+' : ''}
                      {formatEur(pos.unrealizedPnlEur)}
                    </td>
                    <td
                      className={`py-2.5 text-right lg-num ${
                        pos.unrealizedPnlPct >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      {formatPct(pos.unrealizedPnlPct)}
                    </td>
                    <td className="py-2.5 text-right lg-num text-zinc-300">
                      {totalNetWorth > 0
                        ? `${((pos.marketValueEur / totalNetWorth) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                    <td className="py-2.5 text-right lg-num privacy-blur text-zinc-300">
                      {formatEur(pos.livePriceEur)}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Cashflow & Focus Operativo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 lg-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Cashflow Mensile {selectedYear}</h2>
            <div className="text-xs text-zinc-400">
              YTD Risparmio netto:{' '}
              <span className="text-[#30D158] font-semibold lg-num privacy-blur">
                {formatEur(ytdTotals.net)}
              </span>
            </div>
          </div>
          <div className="h-56 mb-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflowRows}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="label" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#16161b',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: '14px',
                    color: '#f4f4f5',
                  }}
                  itemStyle={{ color: '#f4f4f5' }}
                  labelStyle={{ color: '#a1a1aa' }}
                  formatter={(val: number) => formatEur(val)}
                />
                <Legend
                  verticalAlign="bottom"
                  height={28}
                  iconType="circle"
                  wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                />
                <Bar dataKey="totalIncome" name="Entrate" fill="#30D158" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Spese" fill="#FF453A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="invested" name="Investito" fill="#d4d4d8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Focus Operativo</h2>
          <div className="lg-card-nested p-3.5 text-xs">
            <div className="font-semibold text-zinc-200 mb-1">Liquidità &amp; Cuscinetto</div>
            <div className="text-zinc-300">
              {liqRatio > 0.6
                ? 'Liquidità elevata (>60% del patrimonio): verifica su Strategia quanta parte allocare sui tuoi obiettivi.'
                : `Liquidità al ${(liqRatio * 100).toFixed(0)}% del patrimonio (${formatEur(totalLiquidity, 0)} totali), ben bilanciata.`}
            </div>
          </div>
          <div className="lg-card-nested p-3.5 text-xs">
            <div className="font-semibold text-[#30D158] mb-1">Progetti Attivi ({dynamicGoalCards.length})</div>
            <div className="text-zinc-300 space-y-0.5">
              {dynamicGoalCards.slice(0, 3).map((c) => (
                <div key={c.goal.id} className="flex items-center justify-between gap-2">
                  <span className="truncate flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: c.goal.color }} />
                    {c.goal.label}
                  </span>
                  <span className="lg-num privacy-blur text-zinc-200 font-medium shrink-0">
                    {formatEur(c.totalVal, 0)}
                    {c.progressPct !== null ? ` (${(c.progressPct * 100).toFixed(0)}%)` : ''}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="lg-card-nested p-3.5 text-xs">
            <div className="font-semibold text-white mb-1">Ritmo Risparmio &amp; PAC</div>
            <div className="text-zinc-300">
              PAC <span className="lg-num privacy-blur font-medium text-white">{formatEur(totalPacMonthly, 0)}/m</span> •
              Risparmio medio <span className="lg-num privacy-blur font-medium text-[#30D158]">{formatEur(avgMonthlySavingReal, 0)}/m</span>{' '}
              (<span className="lg-num">{(avgSavingRateReal * 100).toFixed(0)}%</span> delle entrate)
            </div>
          </div>
        </div>
      </div>

      {/* Category Subcategory Drill-Down Modal */}
      {drillCategory && drillData && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDrillCategory(null)}
        >
          <div
            className="lg-popover lg-animate-sheet w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: drillCategory.color }}
                  />
                  <h3 className="text-lg font-bold text-white">
                    {drillCategory.name} — Anno {selectedYear}
                  </h3>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Totale annuo: <strong className="text-white lg-num privacy-blur">{formatEur(drillData.catTotal)}</strong> •{' '}
                  {drillData.filteredList.length} movimenti selezionati
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillCategory(null)}
                className="p-1.5 rounded-lg bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Subcategory breakdown pills & bars */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Sottocategorie (clicca per filtrare grafico e movimenti)</span>
                {drillSubId !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setDrillSubId('ALL')}
                    className="text-zinc-200 hover:underline cursor-pointer"
                  >
                    Mostra tutte
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {drillData.subRows.map((sub) => {
                  const pct = drillData.catTotal > 0 ? (sub.total / drillData.catTotal) * 100 : 0;
                  const active = drillSubId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setDrillSubId(active ? 'ALL' : sub.id)}
                      className={`w-full text-left rounded-xl border p-2.5 transition cursor-pointer ${
                        active
                          ? 'bg-white/[0.1] border-white/30'
                          : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-white">
                          {sub.name} <span className="text-zinc-500">({sub.count})</span>
                        </span>
                        <span className="lg-num text-zinc-200">
                          <span className="privacy-blur">{formatEur(sub.total)}</span> ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: drillCategory.color }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Monthly Bar Chart */}
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={drillData.monthlySeries}>
                  <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="month" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#16161b',
                      borderColor: 'rgba(255,255,255,0.14)',
                      borderRadius: '14px',
                      color: '#f4f4f5',
                    }}
                    itemStyle={{ color: '#f4f4f5' }}
                    labelStyle={{ color: '#a1a1aa' }}
                    formatter={(val: number) => formatEur(val)}
                  />
                  <Bar dataKey="amount" name={drillCategory.name} fill={drillCategory.color} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Latest movements in category/subcategory */}
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              <div className="text-xs font-medium text-zinc-400 mb-1">Ultimi movimenti</div>
              {drillData.filteredList.slice(0, 20).map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between rounded-xl lg-card-nested px-3 py-2 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-zinc-200 font-medium truncate">
                      {e.subcategory_id ? drillData.subMap.get(e.subcategory_id)?.name : 'Generale'}
                      {e.notes ? ` • ${e.notes}` : ''}
                    </div>
                    <div className="text-[11px] text-zinc-500 lg-num">{e.expense_date}</div>
                  </div>
                  <div className="lg-num privacy-blur font-semibold text-white shrink-0">
                    {formatEur(e.amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
