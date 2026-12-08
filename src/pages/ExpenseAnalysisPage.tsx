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
          <p className="hidden sm:block text-sm text-zinc-400">
            Matrice per Categoria/Sottocategoria, filtro per tag/note e drill-down dettagliato
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-none min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Filtra per tag / note..."
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
              className="lg-input w-full pl-8 pr-7 py-2 text-xs sm:text-sm placeholder:text-zinc-500"
            />
            {tagQuery && (
              <button
                type="button"
                onClick={() => setTagQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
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
          <span className="text-xs text-[#30D158]">
            Totale filtrato:{' '}
            <span className="lg-num privacy-blur font-semibold">{formatEur(matrix.grandTotal)}</span>
          </span>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="month" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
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
              <tr className="border-b border-white/[0.08] text-zinc-400">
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
            <tbody className="divide-y divide-white/[0.05]">
              {matrix.rows.map((row) => {
                const isOpen = Boolean(expanded[row.category.id]);
                const pct = matrix.grandTotal > 0 ? (row.total / matrix.grandTotal) * 100 : 0;
                return (
                  <React.Fragment key={row.category.id}>
                    <tr
                      onClick={() => toggleCat(row.category.id)}
                      className="bg-white/[0.03] hover:bg-white/[0.06] cursor-pointer font-semibold transition"
                    >
                      <td className="py-2.5 pr-4 text-white flex items-center gap-2 whitespace-nowrap">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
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
                          className={`py-2.5 px-2 text-right lg-num whitespace-nowrap ${
                            val > 0 ? 'text-zinc-100 privacy-blur' : 'text-zinc-600'
                          }`}
                        >
                          {val > 0 ? formatEur(val) : '—'}
                        </td>
                      ))}
                      <td className="py-2.5 pl-3 text-right lg-num privacy-blur text-[#0A84FF] whitespace-nowrap">
                        {formatEur(row.total)}
                      </td>
                      <td className="py-2.5 pl-3 text-right lg-num privacy-blur text-zinc-300 whitespace-nowrap">
                        {formatEur(row.monthlyAvg)}
                      </td>
                      <td className="py-2.5 pl-3 text-right lg-num text-zinc-400 whitespace-nowrap">
                        {pct.toFixed(1)}%
                      </td>
                    </tr>

                    {isOpen &&
                      row.subcategories.map((sub) => (
                        <tr key={sub.name} className="hover:bg-white/[0.02] text-zinc-300">
                          <td className="py-2 pr-4 pl-9 text-zinc-400 whitespace-nowrap">{sub.name}</td>
                          {sub.months.map((val, idx) => (
                            <td
                              key={idx}
                              className={`py-2 px-2 text-right lg-num whitespace-nowrap ${
                                val > 0 ? 'text-zinc-300 privacy-blur' : 'text-zinc-700'
                              }`}
                            >
                              {val > 0 ? formatEur(val) : '—'}
                            </td>
                          ))}
                          <td className="py-2 pl-3 text-right lg-num privacy-blur text-zinc-200 whitespace-nowrap">
                            {formatEur(sub.total)}
                          </td>
                          <td className="py-2 pl-3 text-right lg-num privacy-blur text-zinc-500 whitespace-nowrap">
                            {formatEur(sub.total / matrix.activeMonthCount)}
                          </td>
                          <td className="py-2 pl-3 text-right lg-num text-zinc-500 whitespace-nowrap">
                            {row.total > 0 ? `${((sub.total / row.total) * 100).toFixed(0)}%` : '0%'}
                          </td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}

              {/* Grand Total Footer */}
              <tr className="border-t border-white/[0.12] bg-white/[0.04] font-bold text-white">
                <td className="py-3 pr-4 whitespace-nowrap">TOTALE MENSILE</td>
                {matrix.monthlyTotals.map((val, idx) => (
                  <td key={idx} className="py-3 px-2 text-right lg-num privacy-blur text-[#30D158] whitespace-nowrap">
                    {formatEur(val)}
                  </td>
                ))}
                <td className="py-3 pl-3 text-right lg-num privacy-blur text-[#30D158] whitespace-nowrap">
                  {formatEur(matrix.grandTotal)}
                </td>
                <td className="py-3 pl-3 text-right lg-num privacy-blur text-zinc-300 whitespace-nowrap">
                  {formatEur(matrix.grandTotal / matrix.activeMonthCount)}
                </td>
                <td className="py-3 pl-3 text-right lg-num whitespace-nowrap">100%</td>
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
              <p className="text-xs text-zinc-400">
                Totale categoria: <strong className="text-white lg-num privacy-blur">{formatEur(drillRow.total)}</strong> • Media{' '}
                <span className="lg-num privacy-blur">{formatEur(drillRow.monthlyAvg)}</span>/mese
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
                    className={`lg-chip-btn ${
                      r.category.id === drillRow.category.id ? 'lg-chip-btn-active' : ''
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: r.category.color }}
                    />
                    {r.category.name}
                  </button>
                ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Subcategory bars */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Clicca una sottocategoria per filtrare grafico e movimenti</span>
                {drillSubId !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setDrillSubId('ALL')}
                    className="text-[#0A84FF] hover:underline cursor-pointer"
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
                          ? 'bg-[#0A84FF]/15 border-[#0A84FF]/40'
                          : 'bg-white/[0.03] border-white/[0.06] hover:border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-white">{sub.name}</span>
                        <span className="lg-num text-zinc-200">
                          <span className="privacy-blur">{formatEur(sub.total)}</span> ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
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
                    <Bar dataKey="amount" name="Spesa" fill={drillRow.category.color} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {drillMovements.slice(0, 15).map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between rounded-xl lg-card-nested px-3 py-1.5 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="text-zinc-200 font-medium">
                        {e.subcategory_id ? subMap.get(e.subcategory_id)?.name : 'Generale'}
                      </span>
                      {e.notes && <span className="text-zinc-400"> • {e.notes}</span>}
                      <span className="text-zinc-500 lg-num ml-2">{e.expense_date}</span>
                    </div>
                    <span className="lg-num privacy-blur font-semibold text-white shrink-0">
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
