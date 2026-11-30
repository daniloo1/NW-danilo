import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Search, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { buildExpenseMatrix, formatEur, MONTH_LABELS } from '../lib/financeMath';
import { LiquidSelect } from '../components/LiquidSelect';

export function ExpenseAnalysisPage() {
  const { expenses, categories, subcategories, paymentMethods } = useFinance();
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [filterPmId, setFilterPmId] = useState<string>('ALL');
  const [tagQuery, setTagQuery] = useState('');
  const [drillCatId, setDrillCatId] = useState<string>('AUTO');
  const [drillSubId, setDrillSubId] = useState<string>('ALL');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const subMap = useMemo(() => new Map(subcategories.map((s) => [s.id, s])), [subcategories]);

  const filteredExpenses = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      if (filterPmId !== 'ALL' && e.payment_method_id !== filterPmId) return false;
      if (q) {
        const notes = (e.notes ?? '').toLowerCase();
        const cname = catMap.get(e.category_id)?.name.toLowerCase() ?? '';
        const sname = e.subcategory_id ? subMap.get(e.subcategory_id)?.name.toLowerCase() ?? '' : '';
        if (!notes.includes(q) && !cname.includes(q) && !sname.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, filterPmId, tagQuery, catMap, subMap]);

  const matrix = useMemo(
    () => buildExpenseMatrix(filteredExpenses, categories, subcategories, selectedYear),
    [filteredExpenses, categories, subcategories, selectedYear],
  );

  // Default drill-down category = highest-spending category in selectedYear
  const resolvedDrillCatId = useMemo(() => {
    if (drillCatId !== 'AUTO' && matrix.rows.some((r) => r.category.id === drillCatId)) {
      return drillCatId;
    }
    const top = matrix.rows.slice().sort((a, b) => b.total - a.total)[0];
    return top?.category.id ?? '';
  }, [drillCatId, matrix.rows]);

  const drillRow = useMemo(
    () => matrix.rows.find((r) => r.category.id === resolvedDrillCatId) ?? null,
    [matrix.rows, resolvedDrillCatId],
  );

  const drillMonthlyChart = useMemo(() => {
    if (!drillRow) return [];
    const subRow =
      drillSubId !== 'ALL'
        ? drillRow.subcategories.find((s) => (s.subcategoryId ?? '__none__') === drillSubId)
        : null;
    return MONTH_LABELS.map((month, idx) => ({
      month,
      amount: Number((subRow ? subRow.months[idx] : drillRow.months[idx]).toFixed(2)),
    }));
  }, [drillRow, drillSubId]);

  const drillMovements = useMemo(() => {
    if (!drillRow) return [];
    const prefix = `${selectedYear}-`;
    return filteredExpenses
      .filter((e) => {
        if (!e.expense_date.startsWith(prefix)) return false;
        if (e.category_id !== drillRow.category.id) return false;
        if (drillSubId !== 'ALL' && (e.subcategory_id ?? '__none__') !== drillSubId) return false;
        return true;
      })
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  }, [filteredExpenses, drillRow, drillSubId, selectedYear]);

  const toggleCat = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const r of matrix.rows) next[r.category.id] = open;
    setExpanded(next);
  };

  const chartData = useMemo(() => {
    return MONTH_LABELS.map((lbl, mIdx) => {
      const point: Record<string, string | number> = { month: lbl };
      for (const r of matrix.rows) {
        point[r.category.name] = Number(r.months[mIdx].toFixed(2));
      }
      return point;
    });
  }, [matrix]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Analisi Spese Annuali &amp; Mensili
          </h1>
          <p className="text-sm text-slate-400">
            Matrice per Categoria/Sottocategoria, filtro per tag/note e drill-down dettagliato
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-none min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Filtra per tag / note..."
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
              className="lg-input w-full pl-8 pr-7 py-2 text-xs sm:text-sm placeholder:text-slate-500"
            />
            {tagQuery && (
              <button
                type="button"
                onClick={() => setTagQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <LiquidSelect
            value={filterPmId}
            onChange={setFilterPmId}
            size="sm"
            className="min-w-[160px]"
            options={[
              { value: 'ALL', label: 'Tutti i metodi' },
              ...paymentMethods.map((pm) => ({ value: pm.id, label: pm.name })),
            ]}
          />
          <LiquidSelect
            value={String(selectedYear)}
            onChange={(val) => setSelectedYear(Number(val))}
            alignMenu="right"
            size="sm"
            className="w-24"
            options={[2025, 2026, 2027].map((y) => ({ value: String(y), label: String(y) }))}
          />
          <div className="lg-segmented">
            <button
              type="button"
              onClick={() => expandAll(true)}
              className={`lg-segmented-btn ${
                matrix.rows.length > 0 && matrix.rows.every((r) => expanded[r.category.id])
                  ? 'lg-segmented-btn-active'
                  : ''
              }`}
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
              Espandi
            </button>
            <button
              type="button"
              onClick={() => expandAll(false)}
              className={`lg-segmented-btn ${
                matrix.rows.every((r) => !expanded[r.category.id])
                  ? 'lg-segmented-btn-active'
                  : ''
              }`}
            >
              <ChevronsDownUp className="h-3.5 w-3.5" />
              Comprimi
            </button>
          </div>
        </div>
      </div>

      {/* Stacked Monthly Chart */}
      <div className="lg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-semibold text-white">
            Distribuzione Mensile per Categoria ({selectedYear})
          </h2>
          <span className="text-xs font-mono text-emerald-300">
            Totale filtrato: {formatEur(matrix.grandTotal)}
          </span>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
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
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              {matrix.rows.map((r) => (
                <Bar
                  key={r.category.id}
                  dataKey={r.category.name}
                  stackId="a"
                  fill={r.category.color}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Expandable Matrix */}
      <div className="lg-card p-5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="pb-3 pr-4 font-semibold min-w-[190px]">Categoria / Sottocategoria</th>
                {MONTH_LABELS.map((m) => (
                  <th key={m} className="pb-3 px-2 text-right font-medium whitespace-nowrap">
                    {m}
                  </th>
                ))}
                <th className="pb-3 pl-3 text-right font-semibold text-white whitespace-nowrap">TOTALE {selectedYear}</th>
                <th className="pb-3 pl-3 text-right font-medium whitespace-nowrap">Media/Mese</th>
                <th className="pb-3 pl-3 text-right font-medium">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {matrix.rows.map((row) => {
                const isOpen = Boolean(expanded[row.category.id]);
                const pct = matrix.grandTotal > 0 ? (row.total / matrix.grandTotal) * 100 : 0;
                return (
                  <React.Fragment key={row.category.id}>
                    <tr
                      onClick={() => toggleCat(row.category.id)}
                      className="bg-slate-800/35 hover:bg-slate-800/60 cursor-pointer font-semibold"
                    >
                      <td className="py-2.5 pr-4 text-white flex items-center gap-2 whitespace-nowrap">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: row.category.color }}
                        />
                        <span>{row.category.name}</span>
                      </td>
                      {row.months.map((val, idx) => (
                        <td
                          key={idx}
                          className={`py-2.5 px-2 text-right font-mono whitespace-nowrap ${
                            val > 0 ? 'text-slate-100' : 'text-slate-600'
                          }`}
                        >
                          {val > 0 ? formatEur(val) : '—'}
                        </td>
                      ))}
                      <td className="py-2.5 pl-3 text-right font-mono text-indigo-300 whitespace-nowrap">
                        {formatEur(row.total)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-slate-300 whitespace-nowrap">
                        {formatEur(row.monthlyAvg)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-slate-400 whitespace-nowrap">
                        {pct.toFixed(1)}%
                      </td>
                    </tr>

                    {isOpen &&
                      row.subcategories.map((sub) => (
                        <tr key={sub.name} className="hover:bg-slate-900/50 text-slate-300">
                          <td className="py-2 pr-4 pl-9 text-slate-400 whitespace-nowrap">{sub.name}</td>
                          {sub.months.map((val, idx) => (
                            <td
                              key={idx}
                              className={`py-2 px-2 text-right font-mono whitespace-nowrap ${
                                val > 0 ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              {val > 0 ? formatEur(val) : '—'}
                            </td>
                          ))}
                          <td className="py-2 pl-3 text-right font-mono text-slate-200 whitespace-nowrap">
                            {formatEur(sub.total)}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono text-slate-500 whitespace-nowrap">
                            {formatEur(sub.total / matrix.activeMonthCount)}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono text-slate-500 whitespace-nowrap">
                            {row.total > 0 ? `${((sub.total / row.total) * 100).toFixed(0)}%` : '0%'}
                          </td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}

              {/* Grand Total Footer */}
              <tr className="border-t-2 border-slate-700 bg-slate-950 font-bold text-white">
                <td className="py-3 pr-4 whitespace-nowrap">TOTALE MENSILE</td>
                {matrix.monthlyTotals.map((val, idx) => (
                  <td key={idx} className="py-3 px-2 text-right font-mono text-emerald-300 whitespace-nowrap">
                    {formatEur(val)}
                  </td>
                ))}
                <td className="py-3 pl-3 text-right font-mono text-emerald-400 whitespace-nowrap">
                  {formatEur(matrix.grandTotal)}
                </td>
                <td className="py-3 pl-3 text-right font-mono text-slate-300 whitespace-nowrap">
                  {formatEur(matrix.grandTotal / matrix.activeMonthCount)}
                </td>
                <td className="py-3 pl-3 text-right font-mono whitespace-nowrap">100%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Subcategory Drill-Down Panel */}
      {drillRow && (
        <div className="lg-card p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Drill-down Sottocategorie — {drillRow.category.name} ({selectedYear})
              </h2>
              <p className="text-xs text-slate-400">
                Totale categoria: <strong className="text-white">{formatEur(drillRow.total)}</strong> • Media{' '}
                {formatEur(drillRow.monthlyAvg)}/mese
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {matrix.rows
                .slice()
                .sort((a, b) => b.total - a.total)
                .map((r) => (
                  <button
                    key={r.category.id}
                    type="button"
                    onClick={() => {
                      setDrillCatId(r.category.id);
                      setDrillSubId('ALL');
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium border transition cursor-pointer ${
                      r.category.id === drillRow.category.id
                        ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {r.category.name}
                  </button>
                ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Subcategory bars */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Clicca una sottocategoria per filtrare grafico e movimenti</span>
                {drillSubId !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setDrillSubId('ALL')}
                    className="text-indigo-400 hover:underline cursor-pointer"
                  >
                    Tutte
                  </button>
                )}
              </div>
              {drillRow.subcategories
                .filter((s) => s.total > 0)
                .sort((a, b) => b.total - a.total)
                .map((sub) => {
                  const sid = sub.subcategoryId ?? '__none__';
                  const pct = drillRow.total > 0 ? (sub.total / drillRow.total) * 100 : 0;
                  const active = drillSubId === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => setDrillSubId(active ? 'ALL' : sid)}
                      className={`w-full text-left rounded-xl border p-2.5 transition cursor-pointer ${
                        active
                          ? 'bg-indigo-500/15 border-indigo-500/40'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-white">{sub.name}</span>
                        <span className="font-mono text-slate-200">
                          {formatEur(sub.total)} ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, pct)}%`,
                            backgroundColor: drillRow.category.color,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
            </div>

            {/* Right: Monthly trend + movements */}
            <div className="space-y-4">
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={drillMonthlyChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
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
                    <Bar dataKey="amount" name="Spesa" fill={drillRow.category.color} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {drillMovements.slice(0, 15).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-1.5 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="text-slate-200 font-medium">
                        {e.subcategory_id ? subMap.get(e.subcategory_id)?.name : 'Generale'}
                      </span>
                      {e.notes && <span className="text-slate-400"> • {e.notes}</span>}
                      <span className="text-slate-500 font-mono ml-2">{e.expense_date}</span>
                    </div>
                    <span className="font-mono font-semibold text-white shrink-0">
                      {formatEur(e.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
