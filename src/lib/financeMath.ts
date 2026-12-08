import type {
  Asset,
  AssetPrice,
  AssetTransaction,
  Category,
  ComputedPosition,
  Expense,
  IncomeEntry,
  MonthlySnapshot,
  Subcategory,
} from '../types/finance';

export const SUPPORTED_YEARS = [2025, 2026, 2027, 2028] as const;

export const MONTH_LABELS = [
  'Gen',
  'Feb',
  'Mar',
  'Apr',
  'Mag',
  'Giu',
  'Lug',
  'Ago',
  'Set',
  'Ott',
  'Nov',
  'Dic',
];

const FULL_MONTHS_IT = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

/** Formatta "2026-11" o "2026-11-01" come "novembre 26". */
export function formatMonthYearLabel(ym: string): string {
  const year = ym.slice(2, 4);
  const mIdx = Number(ym.slice(5, 7)) - 1;
  const monthName = FULL_MONTHS_IT[mIdx] ?? ym.slice(5, 7);
  return `${monthName} ${year}`;
}

export function formatEur(value: number, decimals = 2): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatPct(value: number, decimals = 1): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${(value * 100).toFixed(decimals)}%`;
}

export function formatQty(value: number): string {
  if (Math.abs(value) < 0.01) return value.toFixed(6);
  if (Number.isInteger(value)) return value.toString();
  return value.toLocaleString('it-IT', { maximumFractionDigits: 6 });
}

export function computePortfolioPositions(
  assets: Asset[],
  transactions: AssetTransaction[],
  prices: AssetPrice[],
): ComputedPosition[] {
  const priceMap = new Map(prices.map((p) => [p.asset_id, p]));
  const txByAsset = new Map<string, AssetTransaction[]>();

  for (const tx of transactions) {
    const list = txByAsset.get(tx.asset_id) ?? [];
    list.push(tx);
    txByAsset.set(tx.asset_id, list);
  }

  return assets.map((asset) => {
    const assetTxs = (txByAsset.get(asset.id) ?? []).slice().sort((a, b) => {
      if (a.tx_date !== b.tx_date) return a.tx_date.localeCompare(b.tx_date);
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

    let qty = 0;
    let costBasis = 0;
    let realizedPnl = 0;

    for (const tx of assetTxs) {
      const q = Number(tx.quantity);
      const total = Number(tx.total_amount_eur);
      if (tx.tx_type === 'BUY') {
        qty += q;
        costBasis += total;
      } else if (tx.tx_type === 'SELL') {
        const avgCostBefore = qty > 1e-9 ? costBasis / qty : 0;
        const soldQty = Math.min(q, qty);
        const soldCost = soldQty * avgCostBefore;
        const txRealized =
          tx.realized_pnl_eur !== null && tx.realized_pnl_eur !== undefined
            ? Number(tx.realized_pnl_eur)
            : total - soldCost;
        realizedPnl += txRealized;
        qty = Math.max(0, qty - soldQty);
        costBasis = Math.max(0, costBasis - soldCost);
        if (qty < 1e-8) {
          qty = 0;
          costBasis = 0;
        }
      }
    }

    const avgCostEur = qty > 1e-9 ? costBasis / qty : 0;
    const priceInfo = priceMap.get(asset.id);
    const livePriceEur = priceInfo ? Number(priceInfo.price_eur) : avgCostEur;
    const priceNative = priceInfo ? Number(priceInfo.price_native) : livePriceEur;
    const marketValueEur = qty * livePriceEur;
    const unrealizedPnlEur = marketValueEur - costBasis;
    const unrealizedPnlPct = costBasis > 0 ? unrealizedPnlEur / costBasis : 0;

    return {
      asset,
      quantity: qty,
      avgCostEur,
      costBasisEur: costBasis,
      livePriceEur,
      priceNative,
      currency: priceInfo?.currency ?? asset.quote_currency,
      priceUpdatedAt: priceInfo?.updated_at ?? null,
      marketValueEur,
      unrealizedPnlEur,
      unrealizedPnlPct,
      realizedPnlEur: realizedPnl,
      isClosed: qty < 1e-8 || asset.status === 'closed',
    };
  });
}

export function calculateSellPreview(
  currentQty: number,
  avgCostEur: number,
  sellQty: number,
  sellUnitPriceEur: number,
) {
  const validSellQty = Math.min(Math.max(0, sellQty), currentQty);
  const proceedsEur = validSellQty * sellUnitPriceEur;
  const costRemovedEur = validSellQty * avgCostEur;
  const realizedPnlEur = proceedsEur - costRemovedEur;
  const remainingQty = Math.max(0, currentQty - validSellQty);
  const isFullExit = remainingQty < 1e-8;
  return {
    validSellQty,
    proceedsEur,
    costRemovedEur,
    realizedPnlEur,
    remainingQty: isFullExit ? 0 : remainingQty,
    isFullExit,
  };
}

export interface SubcategoryMatrixRow {
  subcategoryId: string | null;
  name: string;
  months: number[];
  total: number;
}

export interface CategoryMatrixRow {
  category: Category;
  months: number[];
  total: number;
  monthlyAvg: number;
  subcategories: SubcategoryMatrixRow[];
}

export function buildExpenseMatrix(
  expenses: Expense[],
  categories: Category[],
  subcategories: Subcategory[],
  year: number,
) {
  const yearPrefix = `${year}-`;
  const yearExpenses = expenses.filter((e) => e.expense_date.startsWith(yearPrefix));
  const monthlyTotals = Array(12).fill(0) as number[];

  const activeMonthsSet = new Set<number>();
  for (const e of yearExpenses) {
    const m = Number(e.expense_date.slice(5, 7)) - 1;
    if (m >= 0 && m < 12) {
      monthlyTotals[m] += Number(e.amount);
      if (Number(e.amount) > 0) activeMonthsSet.add(m);
    }
  }
  const activeMonthCount = Math.max(1, activeMonthsSet.size);

  const sortedCats = categories.slice().sort((a, b) => a.sort_order - b.sort_order);
  const rows: CategoryMatrixRow[] = sortedCats.map((cat) => {
    const catExpenses = yearExpenses.filter((e) => e.category_id === cat.id);
    const catMonths = Array(12).fill(0) as number[];
    for (const e of catExpenses) {
      const m = Number(e.expense_date.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) catMonths[m] += Number(e.amount);
    }
    const catTotal = catMonths.reduce((acc, v) => acc + v, 0);

    const catSubs = subcategories
      .filter((s) => s.category_id === cat.id)
      .sort((a, b) => a.sort_order - b.sort_order);

    const subRows: SubcategoryMatrixRow[] = catSubs.map((sub) => {
      const subMonths = Array(12).fill(0) as number[];
      for (const e of catExpenses) {
        if (e.subcategory_id === sub.id) {
          const m = Number(e.expense_date.slice(5, 7)) - 1;
          if (m >= 0 && m < 12) subMonths[m] += Number(e.amount);
        }
      }
      return {
        subcategoryId: sub.id,
        name: sub.name,
        months: subMonths,
        total: subMonths.reduce((acc, v) => acc + v, 0),
      };
    });

    // Catch expenses without subcategory
    const uncategorizedSubs = catExpenses.filter((e) => !e.subcategory_id);
    if (uncategorizedSubs.length > 0) {
      const uncatMonths = Array(12).fill(0) as number[];
      for (const e of uncategorizedSubs) {
        const m = Number(e.expense_date.slice(5, 7)) - 1;
        if (m >= 0 && m < 12) uncatMonths[m] += Number(e.amount);
      }
      subRows.push({
        subcategoryId: null,
        name: '(Senza sottocategoria)',
        months: uncatMonths,
        total: uncatMonths.reduce((acc, v) => acc + v, 0),
      });
    }

    return {
      category: cat,
      months: catMonths,
      total: catTotal,
      monthlyAvg: catTotal / activeMonthCount,
      subcategories: subRows,
    };
  });

  const grandTotal = monthlyTotals.reduce((acc, v) => acc + v, 0);
  return { rows, monthlyTotals, grandTotal, activeMonthCount };
}

export interface MonthlyCashflowRow {
  monthIndex: number; // 0..11
  label: string;
  salary: number;
  extra: number;
  totalIncome: number;
  expenses: number;
  netCashflow: number;
  invested: number;
  afterInvestments: number;
  nwEndOfMonth: number | null;
}

export function computeMonthlyCashflow(
  incomes: IncomeEntry[],
  expenses: Expense[],
  transactions: AssetTransaction[],
  snapshots: MonthlySnapshot[],
  year: number,
): MonthlyCashflowRow[] {
  const yearPrefix = `${year}-`;
  const snapMap = new Map(
    snapshots
      .filter((s) => s.snapshot_month.startsWith(yearPrefix))
      .map((s) => [Number(s.snapshot_month.slice(5, 7)) - 1, s.total_nw_eur]),
  );

  return MONTH_LABELS.map((label, mIdx) => {
    const monthNum = mIdx + 1;
    const monthStr = `${year}-${String(monthNum).padStart(2, '0')}`;

    const salary = incomes
      .filter((i) => i.year === year && i.month === monthNum && i.entry_type === 'salary')
      .reduce((acc, i) => acc + Number(i.amount), 0);

    const extra = incomes
      .filter((i) => i.year === year && i.month === monthNum && i.entry_type === 'extra')
      .reduce((acc, i) => acc + Number(i.amount), 0);

    const totalIncome = salary + extra;

    const expSum = expenses
      .filter((e) => e.expense_date.startsWith(monthStr))
      .reduce((acc, e) => acc + Number(e.amount), 0);

    const invested = transactions
      .filter((t) => t.tx_date.startsWith(monthStr))
      .reduce(
        (acc, t) =>
          acc + (t.tx_type === 'BUY' ? Number(t.total_amount_eur) : -Number(t.total_amount_eur)),
        0,
      );

    const netCashflow = totalIncome - expSum;
    const afterInvestments = netCashflow - invested;

    return {
      monthIndex: mIdx,
      label,
      salary,
      extra,
      totalIncome,
      expenses: expSum,
      netCashflow,
      invested,
      afterInvestments,
      nwEndOfMonth: snapMap.get(mIdx) ?? null,
    };
  });
}

export interface PacProjectionPoint {
  yearIndex: number;
  yearFloat: number;
  label: string;
  contributed: number;
  value: number;
  realValue: number;
  pessimisticValue?: number;
  optimisticValue?: number;
  baselineValue?: number;
  milestoneBranches?: Record<string, number>;
  milestoneRealBranches?: Record<string, number>;
  gain: number;
}

export interface SimulationMilestone {
  id: string;
  name: string;
  year: number;
  amountEur: number;
  postMonthlyContribution?: number | null;
  color: string;
  enabled: boolean;
}

export interface HouseMilestoneConfig {
  enabled: boolean;
  year: number;
  downPaymentEur: number;
  postMonthlyContribution?: number;
}

export interface HouseMilestoneSummary {
  id?: string;
  name?: string;
  color?: string;
  year: number;
  amountEur?: number;
  balanceBefore: number;
  balanceAfter: number;
  shortfallEur: number;
  covered: boolean;
}

export interface PacSimulationResult {
  points: PacProjectionPoint[];
  finalValue: number;
  realFinalValue: number;
  netAfterTaxFinalValue: number;
  estimatedTaxEur: number;
  pessimisticFinalValue: number;
  optimisticFinalValue: number;
  baselineFinalValue: number;
  totalContributed: number;
  totalGain: number;
  monthsToTarget: number | null;
  milestoneSummary: HouseMilestoneSummary | null;
  milestoneSummaries: HouseMilestoneSummary[];
}

/** Simula la crescita composta di un PAC mensile più eventuale quota annuale, milestone personalizzabili, inflazione reale, 3 scenari e stima fiscale. */
export function simulatePacProjection(params: {
  initialCapital: number;
  monthlyContribution: number;
  annualExtra: number;
  annualReturnPct: number;
  years: number;
  targetAmount?: number;
  inflationPct?: number;
  scenarioSpreadPct?: number;
  estimatedTaxRatePct?: number;
  houseMilestone?: HouseMilestoneConfig;
  milestones?: SimulationMilestone[];
}): PacSimulationResult {
  const {
    initialCapital,
    monthlyContribution,
    annualExtra,
    annualReturnPct,
    years,
    targetAmount = 0,
    inflationPct = 2.2,
    scenarioSpreadPct = 2.0,
    estimatedTaxRatePct = 26,
    houseMilestone,
    milestones,
  } = params;

  const totalMonths = Math.max(1, Math.round(years * 12));
  const monthlyRate = annualReturnPct / 100 / 12;
  const pessMonthlyRate = Math.max(-0.05, annualReturnPct - scenarioSpreadPct) / 100 / 12;
  const optMonthlyRate = (annualReturnPct + scenarioSpreadPct) / 100 / 12;
  const inflAnnual = Math.max(0, inflationPct) / 100;

  const activeMilestones: SimulationMilestone[] = (
    milestones && milestones.length > 0
      ? milestones
      : houseMilestone?.enabled
      ? [
          {
            id: 'house',
            name: 'Acquisto Casa',
            year: houseMilestone.year,
            amountEur: houseMilestone.downPaymentEur,
            postMonthlyContribution: houseMilestone.postMonthlyContribution ?? null,
            color: '#38bdf8',
            enabled: true,
          },
        ]
      : []
  )
    .filter((m) => m.enabled && m.year >= 1 && m.year <= years && m.amountEur > 0)
    .sort((a, b) => a.year - b.year);

  const hasMilestones = activeMilestones.length > 0;

  let balance = Math.max(0, initialCapital);
  let pessBalance = Math.max(0, initialCapital);
  let optBalance = Math.max(0, initialCapital);
  let baselineBalance = Math.max(0, initialCapital);
  let contributed = Math.max(0, initialCapital);
  let currentMonthly = Math.max(0, monthlyContribution);
  let monthsToTarget: number | null = targetAmount > 0 && balance >= targetAmount ? 0 : null;
  const milestoneSummaries: HouseMilestoneSummary[] = [];
  const activeBranches: Array<{ id: string; balance: number; monthlyContribution: number }> = [];

  const deflate = (val: number, yrFloat: number) =>
    inflAnnual > 0 ? val / Math.pow(1 + inflAnnual, yrFloat) : val;

  const buildBranchSnapshots = (yrFloat: number) => {
    if (activeBranches.length === 0) return {};
    const milestoneBranches: Record<string, number> = {};
    const milestoneRealBranches: Record<string, number> = {};
    for (const br of activeBranches) {
      milestoneBranches[br.id] = Math.round(br.balance);
      milestoneRealBranches[br.id] = Math.round(deflate(br.balance, yrFloat));
    }
    return { milestoneBranches, milestoneRealBranches };
  };

  const points: PacProjectionPoint[] = [
    {
      yearIndex: 0,
      yearFloat: 0,
      label: 'Oggi',
      contributed: Math.round(contributed),
      value: Math.round(balance),
      realValue: Math.round(balance),
      pessimisticValue: Math.round(pessBalance),
      optimisticValue: Math.round(optBalance),
      ...(hasMilestones ? { baselineValue: Math.round(baselineBalance) } : {}),
      gain: 0,
    },
  ];

  for (let m = 1; m <= totalMonths; m++) {
    balance = balance * (1 + monthlyRate) + currentMonthly;
    pessBalance = pessBalance * (1 + pessMonthlyRate) + currentMonthly;
    optBalance = optBalance * (1 + optMonthlyRate) + currentMonthly;
    baselineBalance = baselineBalance * (1 + monthlyRate) + Math.max(0, monthlyContribution);
    contributed += currentMonthly;
    for (const br of activeBranches) {
      br.balance = br.balance * (1 + monthlyRate) + br.monthlyContribution;
    }

    if (m % 12 === 0 && annualExtra > 0) {
      balance += annualExtra;
      pessBalance += annualExtra;
      optBalance += annualExtra;
      baselineBalance += annualExtra;
      contributed += annualExtra;
      for (const br of activeBranches) {
        br.balance += annualExtra;
      }
    }

    if (hasMilestones) {
      const dueNow = activeMilestones.filter((ms) => Math.round(ms.year * 12) === m);
      if (dueNow.length > 0) {
        const first = dueNow[0];
        if (!activeBranches.some((b) => b.id === first.id)) {
          activeBranches.push({
            id: first.id,
            balance,
            monthlyContribution: currentMonthly,
          });
        }
      }
      if (dueNow.length > 0 && m % 12 === 0) {
        const yr = m / 12;
        points.push({
          yearIndex: yr,
          yearFloat: yr - 0.001,
          label: `Anno ${yr} (pre)`,
          contributed: Math.round(contributed),
          value: Math.round(balance),
          realValue: Math.round(deflate(balance, yr)),
          pessimisticValue: Math.round(pessBalance),
          optimisticValue: Math.round(optBalance),
          baselineValue: Math.round(baselineBalance),
          ...buildBranchSnapshots(yr),
          gain: Math.round(balance - contributed),
        });
      }
      for (const ms of dueNow) {
        const balanceBefore = balance;
        if (!activeBranches.some((b) => b.id === ms.id)) {
          activeBranches.push({
            id: ms.id,
            balance: balanceBefore,
            monthlyContribution: currentMonthly,
          });
        }
        const shortfallEur = Math.max(0, ms.amountEur - balanceBefore);
        balance = Math.max(0, balanceBefore - ms.amountEur);
        pessBalance = Math.max(0, pessBalance - ms.amountEur);
        optBalance = Math.max(0, optBalance - ms.amountEur);
        contributed = Math.max(0, contributed - Math.min(balanceBefore, ms.amountEur));
        milestoneSummaries.push({
          id: ms.id,
          name: ms.name,
          color: ms.color,
          year: ms.year,
          amountEur: ms.amountEur,
          balanceBefore,
          balanceAfter: balance,
          shortfallEur,
          covered: shortfallEur <= 0,
        });
        if (ms.postMonthlyContribution !== undefined && ms.postMonthlyContribution !== null) {
          currentMonthly = Math.max(0, ms.postMonthlyContribution);
        }
      }
    }

    if (monthsToTarget === null && targetAmount > 0 && balance >= targetAmount) {
      monthsToTarget = m;
    }

    if (m % 12 === 0) {
      const yr = m / 12;
      points.push({
        yearIndex: yr,
        yearFloat: yr,
        label: `Anno ${yr}`,
        contributed: Math.round(contributed),
        value: Math.round(balance),
        realValue: Math.round(deflate(balance, yr)),
        pessimisticValue: Math.round(pessBalance),
        optimisticValue: Math.round(optBalance),
        ...(hasMilestones ? { baselineValue: Math.round(baselineBalance) } : {}),
        ...buildBranchSnapshots(yr),
        gain: Math.round(balance - contributed),
      });
    }
  }

  const totalGain = balance - contributed;
  const estimatedTaxEur = totalGain > 0 ? totalGain * (Math.max(0, estimatedTaxRatePct) / 100) : 0;
  const netAfterTaxFinalValue = balance - estimatedTaxEur;
  const realFinalValue = deflate(balance, years);

  return {
    points,
    finalValue: balance,
    realFinalValue,
    netAfterTaxFinalValue,
    estimatedTaxEur,
    pessimisticFinalValue: pessBalance,
    optimisticFinalValue: optBalance,
    baselineFinalValue: baselineBalance,
    totalContributed: contributed,
    totalGain,
    monthsToTarget,
    milestoneSummary: milestoneSummaries[0] ?? null,
    milestoneSummaries,
  };
}

export interface CashflowPoint {
  date: string; // YYYY-MM-DD
  amount: number; // negative = outflow (BUY), positive = inflow (SELL / terminal value)
}

/**
 * Calcola il rendimento annuo pesato sul capitale (XIRR / MWR) tramite bisezione robusta.
 * Restituisce null se non ci sono flussi di segno opposto o se l'orizzonte è inferiore a 7 giorni.
 */
export function computeXirr(cashflows: CashflowPoint[]): number | null {
  const valid = cashflows
    .filter((cf) => Number.isFinite(cf.amount) && Math.abs(cf.amount) > 1e-8 && cf.date)
    .map((cf) => ({
      time: new Date(`${cf.date.slice(0, 10)}T00:00:00Z`).getTime(),
      amount: cf.amount,
    }))
    .filter((cf) => Number.isFinite(cf.time))
    .sort((a, b) => a.time - b.time);

  if (valid.length < 2) return null;
  const hasNeg = valid.some((c) => c.amount < 0);
  const hasPos = valid.some((c) => c.amount > 0);
  if (!hasNeg || !hasPos) return null;

  const t0 = valid[0].time;
  const tLast = valid[valid.length - 1].time;
  const totalDays = (tLast - t0) / 86_400_000;
  if (totalDays < 7) return null;

  const npv = (rate: number): number => {
    let sum = 0;
    for (const cf of valid) {
      const years = (cf.time - t0) / (365 * 86_400_000);
      sum += cf.amount / Math.pow(1 + rate, years);
    }
    return sum;
  };

  let lo = -0.95;
  let hi = 5.0;
  let fLo = npv(lo);
  let fHi = npv(hi);

  if (fLo * fHi > 0) {
    hi = 50.0;
    fHi = npv(hi);
    if (fLo * fHi > 0) return null;
  }

  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-6 || Math.abs(hi - lo) < 1e-7) {
      return mid;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

export interface PortfolioPerformanceSummary {
  xirr: number | null;
  yearModifiedDietz: number | null;
  yearInvestedEur: number;
  yearSoldEur: number;
  yearNetFlowEur: number;
  totalInvestedEur: number;
  totalSoldEur: number;
  firstTxDate: string | null;
  daysInvested: number;
}

/**
 * Calcola XIRR (MWR annualizzato) storico e Modified Dietz (approssimazione TWR) per uno specifico anno (es. 2026).
 */
export function computePortfolioPerformance(params: {
  transactions: AssetTransaction[];
  currentMarketValueEur: number;
  snapshots: MonthlySnapshot[];
  year: number;
  asOfDate?: string;
}): PortfolioPerformanceSummary {
  const { transactions, currentMarketValueEur, snapshots, year } = params;
  const asOf = params.asOfDate ?? new Date().toISOString().slice(0, 10);

  const sortedTx = [...transactions].sort((a, b) => a.tx_date.localeCompare(b.tx_date));
  const firstTxDate = sortedTx.length > 0 ? sortedTx[0].tx_date : null;
  const daysInvested = firstTxDate
    ? Math.max(
        0,
        Math.round(
          (new Date(`${asOf}T00:00:00Z`).getTime() - new Date(`${firstTxDate}T00:00:00Z`).getTime()) /
            86_400_000,
        ),
      )
    : 0;

  let totalInvestedEur = 0;
  let totalSoldEur = 0;
  let yearInvestedEur = 0;
  let yearSoldEur = 0;
  const yearPrefix = `${year}-`;

  const cashflows: CashflowPoint[] = [];
  for (const tx of sortedTx) {
    const amt = Number(tx.total_amount_eur) || 0;
    if (tx.tx_type === 'BUY') {
      totalInvestedEur += amt;
      if (tx.tx_date.startsWith(yearPrefix)) yearInvestedEur += amt;
      cashflows.push({ date: tx.tx_date, amount: -amt });
    } else {
      totalSoldEur += amt;
      if (tx.tx_date.startsWith(yearPrefix)) yearSoldEur += amt;
      cashflows.push({ date: tx.tx_date, amount: amt });
    }
  }

  if (currentMarketValueEur > 0) {
    cashflows.push({ date: asOf, amount: currentMarketValueEur });
  }

  const xirr = computeXirr(cashflows);

  // Modified Dietz for target year (e.g. 2026)
  const prevYearSnaps = snapshots
    .filter((s) => s.snapshot_month < `${year}-01-01`)
    .sort((a, b) => b.snapshot_month.localeCompare(a.snapshot_month));
  const startValue =
    prevYearSnaps.length > 0
      ? Number(prevYearSnaps[0].total_investments_eur) || 0
      : sortedTx
          .filter((tx) => tx.tx_date < `${year}-01-01`)
          .reduce(
            (acc, tx) =>
              acc + (tx.tx_type === 'BUY' ? Number(tx.total_amount_eur) : -Number(tx.total_amount_eur)),
            0,
          );

  const yearStartMs = new Date(`${year}-01-01T00:00:00Z`).getTime();
  const periodEndMs = Math.min(
    new Date(`${year}-12-31T00:00:00Z`).getTime(),
    new Date(`${asOf}T00:00:00Z`).getTime(),
  );
  const totalPeriodDays = Math.max(1, (periodEndMs - yearStartMs) / 86_400_000);

  let weightedFlow = 0;
  const yearNetFlowEur = yearInvestedEur - yearSoldEur;
  for (const tx of sortedTx) {
    if (!tx.tx_date.startsWith(yearPrefix)) continue;
    const txMs = new Date(`${tx.tx_date}T00:00:00Z`).getTime();
    const elapsedDays = Math.max(0, (txMs - yearStartMs) / 86_400_000);
    const weight = Math.max(0, Math.min(1, (totalPeriodDays - elapsedDays) / totalPeriodDays));
    const flow = tx.tx_type === 'BUY' ? Number(tx.total_amount_eur) : -Number(tx.total_amount_eur);
    weightedFlow += flow * weight;
  }

  const avgCapital = Math.max(0, startValue) + weightedFlow;
  const yearModifiedDietz =
    avgCapital > 10 ? (currentMarketValueEur - Math.max(0, startValue) - yearNetFlowEur) / avgCapital : null;

  return {
    xirr,
    yearModifiedDietz,
    yearInvestedEur,
    yearSoldEur,
    yearNetFlowEur,
    totalInvestedEur,
    totalSoldEur,
    firstTxDate,
    daysInvested,
  };
}

export function mapAssetToMacroClass(assetType: string, assetName: string): string {
  const t = assetType.toLowerCase();
  const n = assetName.toLowerCase();
  if (t.includes('crypto') || n.includes('bitcoin') || n.includes('btc') || n.includes('eth')) {
    return 'Crypto';
  }
  if (t.includes('oro') || t.includes('etc') || n.includes('gold') || n.includes('oro')) {
    return 'Oro & ETC';
  }
  if (
    t.includes('reit') ||
    t.includes('immob') ||
    n.includes('reit') ||
    n.includes('property') ||
    n.includes('immobiliar')
  ) {
    return 'Immobiliare (REIT)';
  }
  if (
    t.includes('monet') ||
    n.includes('xeon') ||
    n.includes('overnight') ||
    n.includes('c3m') ||
    n.includes('monetary') ||
    n.includes('cash')
  ) {
    return 'Monetario';
  }
  if (
    t.includes('obblig') ||
    t.includes('bond') ||
    t.includes('btp') ||
    t.includes('titol') ||
    n.includes('bond') ||
    n.includes('btp') ||
    n.includes('treasury') ||
    n.includes('bund') ||
    n.includes('gov') ||
    n.includes('cbef') ||
    n.includes('aggh') ||
    n.includes('vgea')
  ) {
    return 'Titoli di Stato & BTP';
  }
  return 'Azionario';
}

export interface RebalanceInputItem {
  id: string;
  label: string;
  color: string;
  currentValueEur: number;
  targetPct: number; // 0..100
}

export interface RebalanceItemResult extends RebalanceInputItem {
  currentPct: number;
  driftPct: number; // currentPct - targetPct
  suggestedDepositEur: number;
  projectedValueEur: number;
  projectedPct: number;
}

/**
 * Calcola come distribuire un nuovo versamento (senza vendere) per riavvicinare il portafoglio alle % target.
 */
export function computeRebalancePlan(
  items: RebalanceInputItem[],
  depositEur: number,
): RebalanceItemResult[] {
  const safeDeposit = Math.max(0, Number.isFinite(depositEur) ? depositEur : 0);
  const currentTotal = items.reduce((acc, i) => acc + Math.max(0, i.currentValueEur), 0);
  const targetSum = items.reduce((acc, i) => acc + Math.max(0, i.targetPct), 0);
  const futureTotal = currentTotal + safeDeposit;

  const deficits = items.map((item) => {
    const normTargetPct = targetSum > 0 ? (Math.max(0, item.targetPct) / targetSum) * 100 : 0;
    const idealAfter = futureTotal * (normTargetPct / 100);
    return Math.max(0, idealAfter - Math.max(0, item.currentValueEur));
  });

  const totalDeficit = deficits.reduce((acc, d) => acc + d, 0);

  return items.map((item, idx) => {
    const currentVal = Math.max(0, item.currentValueEur);
    const currentPct = currentTotal > 0 ? (currentVal / currentTotal) * 100 : 0;
    const normTargetPct = targetSum > 0 ? (Math.max(0, item.targetPct) / targetSum) * 100 : 0;
    const suggestedDepositEur =
      safeDeposit > 0
        ? totalDeficit > 0
          ? (deficits[idx] / totalDeficit) * safeDeposit
          : safeDeposit * (normTargetPct / 100)
        : 0;
    const projectedValueEur = currentVal + suggestedDepositEur;
    const projectedPct = futureTotal > 0 ? (projectedValueEur / futureTotal) * 100 : 0;

    return {
      ...item,
      currentPct,
      driftPct: currentPct - item.targetPct,
      suggestedDepositEur,
      projectedValueEur,
      projectedPct,
    };
  });
}

export interface GoalTimelineEstimate {
  status: 'reached' | 'achievable' | 'stalled';
  currentEur: number;
  targetEur: number;
  remainingEur: number;
  monthlyContributionEur: number;
  expectedAnnualReturnPct: number;
  monthsWithReturn: number | null;
  monthsLinearNoReturn: number | null;
  monthsSavedByCompounding: number;
  estimatedDateLabel: string | null;
  durationLabel: string | null;
}

/**
 * Stima realistica di raggiungimento di un obiettivo patrimoniale (Patrimonio Netto o singolo progetto)
 * usando contributo mensile reale e capitalizzazione composta mensile, confrontata con il solo risparmio lineare.
 */
export function estimateGoalTimeline(params: {
  currentEur: number;
  targetEur: number;
  monthlyContributionEur: number;
  expectedAnnualReturnPct: number;
  nowDate?: Date;
  maxMonths?: number;
}): GoalTimelineEstimate {
  const {
    currentEur,
    targetEur,
    monthlyContributionEur,
    expectedAnnualReturnPct,
    nowDate = new Date(),
    maxMonths = 600,
  } = params;

  const safeCurrent = Math.max(0, Number.isFinite(currentEur) ? currentEur : 0);
  const safeTarget = Math.max(0, Number.isFinite(targetEur) ? targetEur : 0);
  const remainingEur = Math.max(0, safeTarget - safeCurrent);
  const safeMonthly = Math.max(0, Number.isFinite(monthlyContributionEur) ? monthlyContributionEur : 0);
  const safeAnnualPct = Math.max(0, Number.isFinite(expectedAnnualReturnPct) ? expectedAnnualReturnPct : 0);

  if (safeTarget <= 0 || remainingEur <= 0.01) {
    return {
      status: 'reached',
      currentEur: safeCurrent,
      targetEur: safeTarget,
      remainingEur: 0,
      monthlyContributionEur: safeMonthly,
      expectedAnnualReturnPct: safeAnnualPct,
      monthsWithReturn: 0,
      monthsLinearNoReturn: 0,
      monthsSavedByCompounding: 0,
      estimatedDateLabel: 'Raggiunto',
      durationLabel: 'Raggiunto!',
    };
  }

  const monthsLinearNoReturn =
    safeMonthly > 0 ? Math.ceil(remainingEur / safeMonthly) : null;

  const monthlyRate = safeAnnualPct > 0 ? Math.pow(1 + safeAnnualPct / 100, 1 / 12) - 1 : 0;

  if (safeMonthly <= 0 && (monthlyRate <= 0 || safeCurrent <= 0)) {
    return {
      status: 'stalled',
      currentEur: safeCurrent,
      targetEur: safeTarget,
      remainingEur,
      monthlyContributionEur: safeMonthly,
      expectedAnnualReturnPct: safeAnnualPct,
      monthsWithReturn: null,
      monthsLinearNoReturn: null,
      monthsSavedByCompounding: 0,
      estimatedDateLabel: null,
      durationLabel: null,
    };
  }

  let bal = safeCurrent;
  let monthsWithReturn: number | null = null;
  for (let m = 1; m <= maxMonths; m++) {
    bal = bal * (1 + monthlyRate) + safeMonthly;
    if (bal >= safeTarget) {
      monthsWithReturn = m;
      break;
    }
  }

  if (monthsWithReturn === null) {
    return {
      status: 'stalled',
      currentEur: safeCurrent,
      targetEur: safeTarget,
      remainingEur,
      monthlyContributionEur: safeMonthly,
      expectedAnnualReturnPct: safeAnnualPct,
      monthsWithReturn: null,
      monthsLinearNoReturn,
      monthsSavedByCompounding: 0,
      estimatedDateLabel: 'Oltre 50 anni',
      durationLabel: '> 50 anni',
    };
  }

  const futureDate = new Date(nowDate.getFullYear(), nowDate.getMonth() + monthsWithReturn, 1);
  const estimatedDateLabel = `${MONTH_LABELS[futureDate.getMonth()]} ${futureDate.getFullYear()}`;
  const durationLabel =
    monthsWithReturn >= 18
      ? `~${(monthsWithReturn / 12).toFixed(1).replace('.', ',')} anni`
      : `~${monthsWithReturn} ${monthsWithReturn === 1 ? 'mese' : 'mesi'}`;

  const monthsSavedByCompounding =
    monthsLinearNoReturn !== null ? Math.max(0, monthsLinearNoReturn - monthsWithReturn) : 0;

  return {
    status: 'achievable',
    currentEur: safeCurrent,
    targetEur: safeTarget,
    remainingEur,
    monthlyContributionEur: safeMonthly,
    expectedAnnualReturnPct: safeAnnualPct,
    monthsWithReturn,
    monthsLinearNoReturn,
    monthsSavedByCompounding,
    estimatedDateLabel,
    durationLabel,
  };
}
