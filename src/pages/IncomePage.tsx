import { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { supabase } from '../lib/supabase';
import { formatEur, MONTH_LABELS } from '../lib/financeMath';

export function IncomePage() {
  const { userId, incomes, reloadAll } = useFinance();
  const [selectedYear, setSelectedYear] = useState(2026);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const getValue = (year: number, month: number, type: 'salary' | 'extra') => {
    const key = `${year}-${month}-${type}`;
    if (edits[key] !== undefined) return edits[key];
    const found = incomes.find(
      (i) => i.year === year && i.month === month && i.entry_type === type,
    );
    return found ? String(found.amount) : '';
  };

  const setValue = (year: number, month: number, type: 'salary' | 'extra', val: string) => {
    setEdits((prev) => ({ ...prev, [`${year}-${month}-${type}`]: val }));
  };

  const stats = useMemo(() => {
    const salaries = MONTH_LABELS.map((_, idx) => Number(getValue(selectedYear, idx + 1, 'salary')) || 0);
    const extras = MONTH_LABELS.map((_, idx) => Number(getValue(selectedYear, idx + 1, 'extra')) || 0);
    const totals = salaries.map((s, i) => s + extras[i]);
    const salNonZero = salaries.filter((v) => v > 0);
    const totNonZero = totals.filter((v) => v > 0);
    return {
      salaries,
      extras,
      totals,
      salSum: salaries.reduce((a, b) => a + b, 0),
      salAvg: salNonZero.length > 0 ? salaries.reduce((a, b) => a + b, 0) / salNonZero.length : 0,
      extSum: extras.reduce((a, b) => a + b, 0),
      totSum: totals.reduce((a, b) => a + b, 0),
      totAvg: totNonZero.length > 0 ? totals.reduce((a, b) => a + b, 0) / totNonZero.length : 0,
    };
  }, [incomes, edits, selectedYear]);

  const handleSaveAll = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const rows = [];
      for (let m = 1; m <= 12; m++) {
        for (const type of ['salary', 'extra'] as const) {
          const key = `${selectedYear}-${m}-${type}`;
          if (edits[key] !== undefined) {
            const amt = parseFloat(edits[key].replace(',', '.')) || 0;
            rows.push({
              user_id: userId,
              year: selectedYear,
              month: m,
              entry_type: type,
              amount: amt,
              updated_at: new Date().toISOString(),
            });
          }
        }
      }
      if (rows.length > 0) {
        const { error } = await supabase
          .from('income_entries')
          .upsert(rows, { onConflict: 'user_id,year,month,entry_type' });
        if (error) throw error;
        setEdits({});
        await reloadAll();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Stipendi &amp; Entrate Extra</h1>
          <p className="text-sm text-slate-400">
            Modifica direttamente gli importi mensili di stipendio netto e bonus/rimborsi
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
          >
            {[2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || Object.keys(edits).length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-40"
          >
            <Save className="h-4 w-4" />
            Salva Modifiche
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Totale Stipendi {selectedYear}</div>
          <div className="text-xl font-bold text-white mt-1">{formatEur(stats.salSum)}</div>
          <div className="text-xs text-slate-500 mt-0.5">Media: {formatEur(stats.salAvg)}/mese</div>
        </div>
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Entrate Extra {selectedYear}</div>
          <div className="text-xl font-bold text-indigo-300 mt-1">{formatEur(stats.extSum)}</div>
        </div>
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
          <div className="text-xs text-slate-400">Entrate Totali {selectedYear}</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">{formatEur(stats.totSum)}</div>
          <div className="text-xs text-slate-500 mt-0.5">Media: {formatEur(stats.totAvg)}/mese</div>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs text-slate-400">
              <th className="pb-3">Mese</th>
              <th className="pb-3">Stipendio Netto (€)</th>
              <th className="pb-3">Entrate Extra (€)</th>
              <th className="pb-3 text-right">Totale Mese</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {MONTH_LABELS.map((lbl, idx) => {
              const m = idx + 1;
              return (
                <tr key={lbl} className="hover:bg-slate-800/20">
                  <td className="py-2.5 font-medium text-white">
                    {lbl} {selectedYear}
                  </td>
                  <td className="py-2 pr-4">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={getValue(selectedYear, m, 'salary')}
                      onChange={(e) => setValue(selectedYear, m, 'salary', e.target.value)}
                      className="w-36 rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-white font-mono"
                    />
                  </td>
                  <td className="py-2 pr-4">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={getValue(selectedYear, m, 'extra')}
                      onChange={(e) => setValue(selectedYear, m, 'extra', e.target.value)}
                      className="w-36 rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-indigo-200 font-mono"
                    />
                  </td>
                  <td className="py-2.5 text-right font-mono font-semibold text-emerald-300">
                    {formatEur(stats.totals[idx])}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
