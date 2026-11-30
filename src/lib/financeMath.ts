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
  label: string;
  contributed: number;
  value: number;
  gain: number;
}

export interface PacSimulationResult {
  points: PacProjectionPoint[];
  finalValue: number;
  totalContributed: number;
  totalGain: number;
  monthsToTarget: number | null;
}

/** Simula la crescita composta di un PAC mensile più eventuale quota annuale (es. tredicesima). */
export function simulatePacProjection(params: {
  initialCapital: number;
  monthlyContribution: number;
  annualExtra: number;
  annualReturnPct: number;
  years: number;
  targetAmount?: number;
}): PacSimulationResult {
  const {
    initialCapital,
    monthlyContribution,
    annualExtra,
    annualReturnPct,
    years,
    targetAmount = 0,
  } = params;

  const totalMonths = Math.max(1, Math.round(years * 12));
  const monthlyRate = annualReturnPct / 100 / 12;

  let balance = Math.max(0, initialCapital);
  let contributed = Math.max(0, initialCapital);
  let monthsToTarget: number | null = targetAmount > 0 && balance >= targetAmount ? 0 : null;

  const points: PacProjectionPoint[] = [
    {
      yearIndex: 0,
      label: 'Oggi',
      contributed: Math.round(contributed),
      value: Math.round(balance),
      gain: 0,
    },
  ];

  for (let m = 1; m <= totalMonths; m++) {
    balance = balance * (1 + monthlyRate) + Math.max(0, monthlyContribution);
    contributed += Math.max(0, monthlyContribution);

    if (m % 12 === 0 && annualExtra > 0) {
      balance += annualExtra;
      contributed += annualExtra;
    }

    if (monthsToTarget === null && targetAmount > 0 && balance >= targetAmount) {
      monthsToTarget = m;
    }

    if (m % 12 === 0) {
      const yr = m / 12;
      points.push({
        yearIndex: yr,
        label: `Anno ${yr}`,
        contributed: Math.round(contributed),
        value: Math.round(balance),
        gain: Math.round(balance - contributed),
      });
    }
  }

  return {
    points,
    finalValue: balance,
    totalContributed: contributed,
    totalGain: balance - contributed,
    monthsToTarget,
  };
}
