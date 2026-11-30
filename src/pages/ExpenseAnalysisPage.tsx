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
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { buildExpenseMatrix, formatEur, MONTH_LABELS } from '../lib/financeMath';

export function ExpenseAnalysisPage() {
  const { expenses, categories, subcategories } = useFinance();
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const matrix = useMemo(
    () => buildExpenseMatrix(expenses, categories, subcategories, selectedYear),
    [expenses, categories, subcategories, selectedYear],
  );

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Analisi Spese Annuali &amp; Mensili
          </h1>
          <p className="text-sm text-slate-400">
            Matrice completa per Categoria e Sottocategoria — clicca su una categoria per espandere i dettagli
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => expandAll(true)}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
          >
            Espandi tutte
          </button>
          <button
            type="button"
            onClick={() => expandAll(false)}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
          >
            Comprimi tutte
          </button>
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

      {/* Stacked Monthly Chart */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
        <h2 className="text-sm font-semibold text-white mb-4">
          Distribuzione Mensile per Categoria ({selectedYear})
        </h2>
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
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="pb-3 pr-4 font-semibold min-w-[190px]">Categoria / Sottocategoria</th>
                {MONTH_LABELS.map((m) => (
                  <th key={m} className="pb-3 px-2 text-right font-medium">
                    {m}
                  </th>
                ))}
                <th className="pb-3 pl-3 text-right font-semibold text-white">TOTALE {selectedYear}</th>
                <th className="pb-3 pl-3 text-right font-medium">Media/Mese</th>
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
                      <td className="py-2.5 pr-4 text-white flex items-center gap-2">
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
                          className={`py-2.5 px-2 text-right font-mono ${
                            val > 0 ? 'text-slate-100' : 'text-slate-600'
                          }`}
                        >
                          {val > 0 ? val.toFixed(0) : '—'}
                        </td>
                      ))}
                      <td className="py-2.5 pl-3 text-right font-mono text-indigo-300">
                        {formatEur(row.total)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-slate-300">
                        {formatEur(row.monthlyAvg)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-slate-400">
                        {pct.toFixed(1)}%
                      </td>
                    </tr>

                    {isOpen &&
                      row.subcategories.map((sub) => (
                        <tr key={sub.name} className="hover:bg-slate-900/50 text-slate-300">
                          <td className="py-2 pr-4 pl-9 text-slate-400">{sub.name}</td>
                          {sub.months.map((val, idx) => (
                            <td
                              key={idx}
                              className={`py-2 px-2 text-right font-mono ${
                                val > 0 ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              {val > 0 ? val.toFixed(2) : '—'}
                            </td>
                          ))}
                          <td className="py-2 pl-3 text-right font-mono text-slate-200">
                            {formatEur(sub.total)}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono text-slate-500">
                            {formatEur(sub.total / matrix.activeMonthCount)}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono text-slate-500">
                            {row.total > 0 ? `${((sub.total / row.total) * 100).toFixed(0)}%` : '0%'}
                          </td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}

              {/* Grand Total Footer */}
              <tr className="border-t-2 border-slate-700 bg-slate-950 font-bold text-white">
                <td className="py-3 pr-4">TOTALE MENSILE</td>
                {matrix.monthlyTotals.map((val, idx) => (
                  <td key={idx} className="py-3 px-2 text-right font-mono text-emerald-300">
                    {val > 0 ? val.toFixed(0) : '0'}
                  </td>
                ))}
                <td className="py-3 pl-3 text-right font-mono text-emerald-400">
                  {formatEur(matrix.grandTotal)}
                </td>
                <td className="py-3 pl-3 text-right font-mono text-slate-300">
                  {formatEur(matrix.grandTotal / matrix.activeMonthCount)}
                </td>
                <td className="py-3 pl-3 text-right font-mono">100%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
