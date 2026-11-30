import { useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { supabase } from '../lib/supabase';
import { formatEur } from '../lib/financeMath';

export function SnapshotsPage() {
  const {
    userId,
    snapshots,
    activePositions,
    totalNetWorth,
    totalLiquidity,
    totalInvestmentsValue,
    totalInvestmentsCost,
    reloadAll,
  } = useFinance();

  const [targetMonth, setTargetMonth] = useState(new Date().toISOString().slice(0, 7));
  const [saving, setSaving] = useState(false);

  const handleSaveSnapshot = async () => {
    if (!userId) return;
    setSaving(true);
    try {
      const assetValues: Record<string, number> = {};
      const assetPrices: Record<string, number> = {};
      for (const pos of activePositions) {
        assetValues[pos.asset.name] = Number(pos.marketValueEur.toFixed(2));
        assetPrices[pos.asset.name] = Number(pos.livePriceEur.toFixed(4));
      }
      const { error } = await supabase.from('monthly_snapshots').upsert(
        {
          user_id: userId,
          snapshot_month: `${targetMonth}-01`,
          total_nw_eur: Number(totalNetWorth.toFixed(2)),
          total_liquidity_eur: Number(totalLiquidity.toFixed(2)),
          total_investments_eur: Number(totalInvestmentsValue.toFixed(2)),
          total_invested_cost_eur: Number(totalInvestmentsCost.toFixed(2)),
          details_json: { asset_values: assetValues, asset_prices: assetPrices },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,snapshot_month' },
      );
      if (error) throw error;
      await reloadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    if (!confirm('Eliminare questo snapshot mensile?')) return;
    await supabase.from('monthly_snapshots').delete().eq('id', id);
    await reloadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Storico Net Worth Mensile</h1>
          <p className="text-sm text-slate-400">
            Congela i valori di fine mese con un clic invece di copiarli a mano come su Excel
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={targetMonth}
            onChange={(e) => setTargetMonth(e.target.value)}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            onClick={handleSaveSnapshot}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
          >
            <Camera className="h-4 w-4" />
            Salva Snapshot
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs text-slate-400">
              <th className="pb-3">Mese</th>
              <th className="pb-3 text-right">Liquidità</th>
              <th className="pb-3 text-right">Investimenti</th>
              <th className="pb-3 text-right">Net Worth Totale</th>
              <th className="pb-3 text-right">Δ Mese (€)</th>
              <th className="pb-3 text-right">Azioni</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {snapshots.map((snap, idx) => {
              const prev = idx > 0 ? snapshots[idx - 1].total_nw_eur : null;
              const delta = prev !== null ? snap.total_nw_eur - prev : null;
              return (
                <tr key={snap.id} className="hover:bg-slate-800/30">
                  <td className="py-3 font-mono font-medium text-white">
                    {snap.snapshot_month.slice(0, 7)}
                  </td>
                  <td className="py-3 text-right font-mono text-sky-300">
                    {formatEur(snap.total_liquidity_eur)}
                  </td>
                  <td className="py-3 text-right font-mono text-emerald-300">
                    {formatEur(snap.total_investments_eur)}
                  </td>
                  <td className="py-3 text-right font-mono font-bold text-white">
                    {formatEur(snap.total_nw_eur)}
                  </td>
                  <td
                    className={`py-3 text-right font-mono ${
                      delta === null
                        ? 'text-slate-500'
                        : delta >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {delta === null ? '—' : `${delta >= 0 ? '+' : ''}${formatEur(delta)}`}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteSnapshot(snap.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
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
