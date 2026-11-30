import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  Landmark,
  PiggyBank,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { computeMonthlyCashflow, formatEur, formatPct } from '../lib/financeMath';

const PALETTE = [
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#3b82f6',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#f97316',
  '#14b8a6',
  '#64748b',
];

export function DashboardPage() {
  const {
    settings,
    categories,
    expenses,
    incomes,
    assetTransactions,
    activePositions,
    pacPlans,
    snapshots,
    totalLiquidity,
    totalInvestmentsValue,
    totalNetWorth,
    totalPortfolioPnl,
    totalPortfolioPnlPct,
    totalRealizedPnl,
  } = useFinance();

  const now = new Date();
  const currentYear = now.getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthStr = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const goalPct = nwGoal > 0 ? totalNetWorth / nwGoal : 0;

  // Average net salary for selected year (> 0)
  const salaryEntries = incomes.filter(
    (i) => i.year === selectedYear && i.entry_type === 'salary' && Number(i.amount) > 0,
  );
  const avgSalary =
    salaryEntries.length > 0
      ? salaryEntries.reduce((acc, i) => acc + Number(i.amount), 0) / salaryEntries.length
      : 0;

  const currentMonthExpenses = expenses.filter((e) => e.expense_date.startsWith(currentMonthStr));
  const currentMonthSpend = currentMonthExpenses.reduce((acc, e) => acc + Number(e.amount), 0);
  const prevMonthSpend = expenses
    .filter((e) => e.expense_date.startsWith(prevMonthStr))
    .reduce((acc, e) => acc + Number(e.amount), 0);

  const estimatedSaving = avgSalary - currentMonthSpend;
  const savingRate = avgSalary > 0 ? estimatedSaving / avgSalary : 0;
  const spendDeltaPrev = currentMonthSpend - prevMonthSpend;

  // Monthly category breakdown (current month, NO budgets)
  const categoryBreakdown = useMemo(() => {
    const yearPrefix = `${selectedYear}-`;
    const yearExpenses = expenses.filter((e) => e.expense_date.startsWith(yearPrefix));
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
        return {
          category: cat,
          monthAmt,
          avgMonthly,
          share: currentMonthSpend > 0 ? monthAmt / currentMonthSpend : 0,
        };
      })
      .sort((a, b) => b.monthAmt - a.monthAmt);
  }, [categories, currentMonthExpenses, currentMonthSpend, expenses, selectedYear]);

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
      label: s.snapshot_month.slice(0, 7),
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

  // Allocation Pie Data
  const allocationData = useMemo(() => {
    const list = [
      { name: 'Liquidità', value: Number(totalLiquidity.toFixed(2)), color: '#0ea5e9' },
      ...activePositions.map((p, idx) => ({
        name: p.asset.name,
        value: Number(p.marketValueEur.toFixed(2)),
        color: PALETTE[idx % PALETTE.length],
      })),
    ].filter((x) => x.value > 0);
    return list;
  }, [totalLiquidity, activePositions]);

  // Focus operativo rules
  const totalPacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);
  const liqRatio = totalNetWorth > 0 ? totalLiquidity / totalNetWorth : 0;
  const invRatio = totalNetWorth > 0 ? totalInvestmentsValue / totalNetWorth : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Dashboard Patrimonio</h1>
          <p className="text-sm text-slate-400">
            Panoramica aggiornata al {now.toLocaleDateString('it-IT', { dateStyle: 'long' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">Anno:</label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-white"
          >
            {[2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Top 4 Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Patrimonio Netto</span>
            <Target className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{formatEur(totalNetWorth)}</div>
          <div className="mt-3">
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>{(goalPct * 100).toFixed(1)}% obiettivo</span>
              <span>{formatEur(nwGoal, 0)}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-indigo-500 rounded-full transition-all"
                style={{ width: `${Math.min(100, goalPct * 100)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Liquidità Totale</span>
            <Landmark className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{formatEur(totalLiquidity)}</div>
          <div className="mt-2 text-xs text-slate-400">
            {(liqRatio * 100).toFixed(1)}% del patrimonio totale
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Investimenti Attivi</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{formatEur(totalInvestmentsValue)}</div>
          <div className="mt-2 text-xs text-slate-400">
            {(invRatio * 100).toFixed(1)}% del patrimonio totale
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>P&amp;L Portafoglio</span>
            {totalPortfolioPnl >= 0 ? (
              <ArrowUpRight className="h-4 w-4 text-emerald-400" />
            ) : (
              <ArrowDownRight className="h-4 w-4 text-rose-400" />
            )}
          </div>
          <div
            className={`mt-2 text-2xl font-bold ${
              totalPortfolioPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {totalPortfolioPnl >= 0 ? '+' : ''}
            {formatEur(totalPortfolioPnl)}
          </div>
          <div className="mt-2 text-xs text-slate-400 flex items-center justify-between">
            <span>{formatPct(totalPortfolioPnlPct)} vs carico</span>
            {totalRealizedPnl !== 0 && (
              <span className="text-slate-300">Real.: {formatEur(totalRealizedPnl)}</span>
            )}
          </div>
        </div>
      </div>

      {/* Secondary Monthly KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Stipendio medio ({selectedYear})</div>
            <div className="text-lg font-bold text-white mt-0.5">{formatEur(avgSalary)}</div>
            <div className="text-[11px] text-slate-500">Su {salaryEntries.length} mesi inseriti</div>
          </div>
          <Wallet className="h-8 w-8 text-slate-700" />
        </div>

        <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Spese mese corrente</div>
            <div className="text-lg font-bold text-white mt-0.5">{formatEur(currentMonthSpend)}</div>
            <div className="text-[11px] text-slate-400">
              {spendDeltaPrev >= 0 ? `+${formatEur(spendDeltaPrev)}` : formatEur(spendDeltaPrev)} vs mese scorso
            </div>
          </div>
          <div className="text-xs font-medium px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300">
            {currentMonthExpenses.length} mov.
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Risparmio mensile stimato</div>
            <div
              className={`text-lg font-bold mt-0.5 ${
                estimatedSaving >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatEur(estimatedSaving)}
            </div>
            <div className="text-[11px] text-slate-400">
              {(savingRate * 100).toFixed(1)}% saving rate
            </div>
          </div>
          <PiggyBank className="h-8 w-8 text-slate-700" />
        </div>
      </div>

      {/* Charts Row: NW Trend + Asset Allocation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Trend Patrimonio Netto</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={nwTrendData}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#f8fafc',
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  labelStyle={{ color: '#94a3b8' }}
                  formatter={(val: number) => formatEur(val)}
                />
                <Area
                  type="monotone"
                  dataKey="nw"
                  name="Patrimonio Netto"
                  stroke="#818cf8"
                  strokeWidth={2.5}
                  fill="url(#nwGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="investments"
                  name="Investimenti"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col">
          <h2 className="text-sm font-semibold text-white mb-2">Asset Allocation</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={allocationData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {allocationData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#f8fafc',
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  labelStyle={{ color: '#94a3b8' }}
                  formatter={(val: number) => formatEur(val)}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 max-h-28 overflow-y-auto pr-1">
            {allocationData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 truncate">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-slate-300 truncate">{item.name}</span>
                </div>
                <span className="text-slate-400 font-mono">
                  {totalNetWorth > 0 ? ((item.value / totalNetWorth) * 100).toFixed(1) : '0.0'}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Middle Row: Monthly Expenses by Category (NO BUDGET) + Focus Operativo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-white mb-4">
            Spese mese corrente per Categoria
          </h2>
          <div className="space-y-3">
            {categoryBreakdown.map(({ category, monthAmt, avgMonthly, share }) => (
              <div key={category.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{category.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 text-[11px]">
                      (media {formatEur(avgMonthly, 0)})
                    </span>
                    <span className="font-semibold text-white">{formatEur(monthAmt)}</span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, share * 100)}%`,
                      backgroundColor: category.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Portfolio Summary Table */}
        <div className="lg:col-span-2 rounded-2xl bg-slate-900/80 border border-slate-800 p-5 overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Portafoglio: Valore, P&amp;L e Peso</h2>
            <span className="text-xs text-slate-400">{activePositions.length} asset attivi</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2.5 font-medium">Asset</th>
                  <th className="pb-2.5 font-medium text-right">Valore</th>
                  <th className="pb-2.5 font-medium text-right">Costo</th>
                  <th className="pb-2.5 font-medium text-right">P&amp;L €</th>
                  <th className="pb-2.5 font-medium text-right">P&amp;L %</th>
                  <th className="pb-2.5 font-medium text-right">Peso NW</th>
                  <th className="pb-2.5 font-medium text-right">Prezzo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {activePositions.map((pos) => (
                  <tr key={pos.asset.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-medium text-slate-100">{pos.asset.name}</td>
                    <td className="py-2.5 text-right font-mono text-white">
                      {formatEur(pos.marketValueEur)}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-400">
                      {formatEur(pos.costBasisEur)}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono ${
                        pos.unrealizedPnlEur >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {pos.unrealizedPnlEur >= 0 ? '+' : ''}
                      {formatEur(pos.unrealizedPnlEur)}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono ${
                        pos.unrealizedPnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatPct(pos.unrealizedPnlPct)}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-300">
                      {totalNetWorth > 0
                        ? `${((pos.marketValueEur / totalNetWorth) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-300">
                      {formatEur(pos.livePriceEur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Cashflow & Focus Operativo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Cashflow Mensile {selectedYear}</h2>
            <div className="text-xs text-slate-400">
              YTD Risparmio netto: <span className="text-emerald-400 font-semibold">{formatEur(ytdTotals.net)}</span>
            </div>
          </div>
          <div className="h-56 mb-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflowRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#f8fafc',
                  }}
                  itemStyle={{ color: '#f8fafc' }}
                  labelStyle={{ color: '#94a3b8' }}
                  formatter={(val: number) => formatEur(val)}
                />
                <Bar dataKey="totalIncome" name="Entrate" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Spese" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="invested" name="Investito" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Focus Operativo</h2>
          <div className="rounded-xl bg-slate-800/50 border border-slate-700/60 p-3.5 text-xs">
            <div className="font-semibold text-sky-300 mb-1">Liquidità</div>
            <div className="text-slate-300">
              {liqRatio > 0.6
                ? 'Liquidità molto alta (>60%): valuta se una parte può lavorare meglio.'
                : 'Liquidità proporzionata al patrimonio attuale.'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-800/50 border border-slate-700/60 p-3.5 text-xs">
            <div className="font-semibold text-emerald-300 mb-1">Investimenti</div>
            <div className="text-slate-300">
              {invRatio < 0.25
                ? 'Quota investita bassa (<25%): il PAC può aumentare gradualmente se coerente col rischio.'
                : 'Quota investita già ben visibile nel patrimonio.'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-800/50 border border-slate-700/60 p-3.5 text-xs">
            <div className="font-semibold text-indigo-300 mb-1">PAC Programmato</div>
            <div className="text-slate-300">
              {formatEur(totalPacMonthly, 0)}/mese (
              {avgSalary > 0 ? `${((totalPacMonthly / avgSalary) * 100).toFixed(1)}%` : '0%'} dello
              stipendio medio)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
