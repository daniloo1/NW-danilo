import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Check, Scale, Sparkles, TrendingUp } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { supabase } from '../lib/supabase';
import {
  computePortfolioPerformance,
  computeRebalancePlan,
  formatEur,
  formatPct,
  mapAssetToMacroClass,
  SUPPORTED_YEARS,
  type RebalanceInputItem,
} from '../lib/financeMath';
import { LiquidSelect } from './LiquidSelect';
import type { TargetAllocationConfig } from '../types/finance';

const MACRO_ORDER = [
  { key: 'Azionario', color: '#30D158' },
  { key: 'Oro & ETC', color: '#f59e0b' },
  { key: 'Crypto', color: '#a855f7' },
  { key: 'Obbligazioni & Monetario', color: '#38bdf8' },
  { key: 'Liquidità', color: '#a1a1aa' },
] as const;

const DEFAULT_MACRO_TARGETS: Record<string, number> = {
  Azionario: 55,
  'Oro & ETC': 15,
  Crypto: 5,
  'Obbligazioni & Monetario': 15,
  Liquidità: 10,
};

const ASSET_COLORS = ['#30D158', '#e4e4e7', '#38bdf8', '#f59e0b', '#a855f7', '#fb7185', '#2dd4bf'];

export function PortfolioAnalytics() {
  const {
    userId,
    selectedYear,
    setSelectedYear,
    settings,
    activePositions,
    assetTransactions,
    snapshots,
    pacPlans,
    totalInvestmentsValue,
    totalLiquidity,
    reloadAll,
  } = useFinance();
  const { toast } = useFeedback();

  const savedCfg = settings?.target_allocation_json;
  const [mode, setMode] = useState<'macro' | 'asset'>(savedCfg?.mode ?? 'macro');
  const [macroTargets, setMacroTargets] = useState<Record<string, number>>(() => ({
    ...DEFAULT_MACRO_TARGETS,
    ...(savedCfg?.macroTargets ?? {}),
  }));
  const [assetTargets, setAssetTargets] = useState<Record<string, number>>(
    () => savedCfg?.assetTargets ?? {},
  );
  const [savingTargets, setSavingTargets] = useState(false);

  const defaultPacMonthly = useMemo(
    () =>
      Math.round(
        pacPlans
          .filter((p) => p.is_active)
          .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0),
      ) || 500,
    [pacPlans],
  );
  const [depositInput, setDepositInput] = useState<string>(String(defaultPacMonthly));
  const [inflationInput, setInflationInput] = useState<string>('2.2');
  const [benchmarkInput, setBenchmarkInput] = useState<string>('8.5');

  // Initialize default asset targets proportionally if empty
  useEffect(() => {
    if (activePositions.length === 0) return;
    if (Object.keys(assetTargets).length === 0) {
      const init: Record<string, number> = {};
      const total = activePositions.reduce((a, p) => a + p.marketValueEur, 0);
      activePositions.forEach((p) => {
        init[p.asset.id] =
          total > 0 ? Math.round((p.marketValueEur / total) * 100) : Math.round(100 / activePositions.length);
      });
      setAssetTargets(init);
    }
  }, [activePositions, assetTargets]);

  // Performance for selectedYear & Full History XIRR (MWR) + TWR (Modified Dietz)
  const perf = useMemo(
    () =>
      computePortfolioPerformance({
        transactions: assetTransactions,
        currentMarketValueEur: totalInvestmentsValue,
        snapshots,
        year: selectedYear,
      }),
    [assetTransactions, totalInvestmentsValue, snapshots, selectedYear],
  );

  // Detect IWDA position live return if held
  const iwdaPos = useMemo(
    () =>
      activePositions.find(
        (p) =>
          p.asset.ticker_yahoo.toUpperCase().includes('IWDA') ||
          p.asset.name.toUpperCase().includes('IWDA'),
      ),
    [activePositions],
  );

  const inflationRate = (parseFloat(inflationInput.replace(',', '.')) || 0) / 100;
  const benchmarkRate = (parseFloat(benchmarkInput.replace(',', '.')) || 0) / 100;
  const realXirr = perf.xirr !== null ? perf.xirr - inflationRate : null;
  const alphaVsBenchmark = perf.xirr !== null ? perf.xirr - benchmarkRate : null;

  const benchmarkChartData = useMemo(
    () =>
      [
        {
          name: 'Portafoglio (XIRR)',
          pct: perf.xirr !== null ? Number((perf.xirr * 100).toFixed(2)) : 0,
          color: '#30D158',
        },
        {
          name: `${selectedYear} (TWR)`,
          pct: perf.yearModifiedDietz !== null ? Number((perf.yearModifiedDietz * 100).toFixed(2)) : 0,
          color: '#e4e4e7',
        },
        ...(iwdaPos
          ? [
              {
                name: 'IWDA (tuo PMC)',
                pct: Number((iwdaPos.unrealizedPnlPct * 100).toFixed(2)),
                color: '#38bdf8',
              },
            ]
          : []),
        {
          name: 'Benchmark MSCI',
          pct: Number((benchmarkRate * 100).toFixed(2)),
          color: '#a1a1aa',
        },
        {
          name: 'Inflazione',
          pct: Number((inflationRate * 100).toFixed(2)),
          color: '#f59e0b',
        },
        {
          name: 'Reale (XIRR−Inf)',
          pct: realXirr !== null ? Number((realXirr * 100).toFixed(2)) : 0,
          color: realXirr !== null && realXirr >= 0 ? '#4ade80' : '#FF453A',
        },
      ],
    [perf, selectedYear, iwdaPos, benchmarkRate, inflationRate, realXirr],
  );

  // Build Rebalance input items
  const rebalanceInputs: RebalanceInputItem[] = useMemo(() => {
    if (mode === 'macro') {
      const sums = new Map<string, number>();
      for (const m of MACRO_ORDER) sums.set(m.key, 0);
      for (const pos of activePositions) {
        const cls = mapAssetToMacroClass(pos.asset.asset_type, pos.asset.name);
        sums.set(cls, (sums.get(cls) ?? 0) + pos.marketValueEur);
      }
      sums.set('Liquidità', totalLiquidity);

      return MACRO_ORDER.map((m) => ({
        id: m.key,
        label: m.key,
        color: m.color,
        currentValueEur: sums.get(m.key) ?? 0,
        targetPct: Number(macroTargets[m.key] ?? 0),
      }));
    }

    return activePositions.map((pos, idx) => ({
      id: pos.asset.id,
      label: pos.asset.name,
      color: ASSET_COLORS[idx % ASSET_COLORS.length],
      currentValueEur: pos.marketValueEur,
      targetPct: Number(assetTargets[pos.asset.id] ?? 0),
    }));
  }, [mode, activePositions, totalLiquidity, macroTargets, assetTargets]);

  const targetSum = useMemo(
    () => rebalanceInputs.reduce((acc, i) => acc + (Number.isFinite(i.targetPct) ? i.targetPct : 0), 0),
    [rebalanceInputs],
  );

  const depositEur = parseFloat(depositInput.replace(',', '.')) || 0;
  const rebalancePlan = useMemo(
    () => computeRebalancePlan(rebalanceInputs, depositEur),
    [rebalanceInputs, depositEur],
  );

  const updateTarget = (id: string, val: string) => {
    const num = Math.max(0, Math.min(100, parseFloat(val.replace(',', '.')) || 0));
    if (mode === 'macro') {
      setMacroTargets((prev) => ({ ...prev, [id]: num }));
    } else {
      setAssetTargets((prev) => ({ ...prev, [id]: num }));
    }
  };

  const normalizeTargets = () => {
    if (targetSum <= 0) return;
    if (mode === 'macro') {
      const next: Record<string, number> = {};
      let running = 0;
      MACRO_ORDER.forEach((m, idx) => {
        const raw = Number(macroTargets[m.key] ?? 0);
        if (idx === MACRO_ORDER.length - 1) {
          next[m.key] = Math.max(0, Number((100 - running).toFixed(1)));
        } else {
          const scaled = Number(((raw / targetSum) * 100).toFixed(1));
          next[m.key] = scaled;
          running += scaled;
        }
      });
      setMacroTargets(next);
    } else {
      const next: Record<string, number> = {};
      let running = 0;
      activePositions.forEach((pos, idx) => {
        const raw = Number(assetTargets[pos.asset.id] ?? 0);
        if (idx === activePositions.length - 1) {
          next[pos.asset.id] = Math.max(0, Number((100 - running).toFixed(1)));
        } else {
          const scaled = Number(((raw / targetSum) * 100).toFixed(1));
          next[pos.asset.id] = scaled;
          running += scaled;
        }
      });
      setAssetTargets(next);
    }
  };

  const handleSaveTargets = async () => {
    if (!userId) return;
    setSavingTargets(true);
    try {
      const payload: TargetAllocationConfig = {
        mode,
        macroTargets,
        assetTargets,
      };
      const { error } = await supabase.from('user_settings').upsert({
        user_id: userId,
        nw_goal_eur: settings?.nw_goal_eur ?? 100000,
        house_goal_eur: settings?.house_goal_eur ?? 35000,
        target_allocation_json: payload,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      await reloadAll();
      toast({ message: 'Target di allocazione salvati correttamente', type: 'success' });
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Errore salvataggio target',
        type: 'error',
      });
    } finally {
      setSavingTargets(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Performance Storica (XIRR / MWR & TWR) + Benchmark */}
      <div className="lg-card p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#30D158]" />
              Performance Pesata nel Tempo &amp; Benchmark ({selectedYear})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              XIRR annualizzato (MWR) sui tuoi flussi reali, rendimento {selectedYear} (Modified Dietz) e confronto con MSCI World &amp; inflazione
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <LiquidSelect
              value={String(selectedYear)}
              onChange={(val) => setSelectedYear(Number(val))}
              alignMenu="right"
              size="xs"
              className="w-24"
              options={SUPPORTED_YEARS.map((y) => ({ value: String(y), label: String(y) }))}
            />
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <span>MSCI %</span>
              <input
                type="number"
                step="0.1"
                value={benchmarkInput}
                onChange={(e) => setBenchmarkInput(e.target.value)}
                className="lg-input w-16 h-8 px-2 text-xs text-center lg-num"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <span>Infl. %</span>
              <input
                type="number"
                step="0.1"
                value={inflationInput}
                onChange={(e) => setInflationInput(e.target.value)}
                className="lg-input w-16 h-8 px-2 text-xs text-center lg-num"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">XIRR Annualizzato (MWR)</div>
            <div
              className={`text-xl font-bold lg-num mt-1 ${
                perf.xirr === null
                  ? 'text-zinc-500'
                  : perf.xirr >= 0
                  ? 'text-[#30D158]'
                  : 'text-[#FF453A]'
              }`}
            >
              {perf.xirr !== null ? formatPct(perf.xirr) : 'N/D'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              {perf.firstTxDate ? `Dal ${perf.firstTxDate} (${perf.daysInvested} gg)` : 'Nessun movimento'}
            </div>
          </div>

          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Rendimento {selectedYear} (TWR)</div>
            <div
              className={`text-xl font-bold lg-num mt-1 ${
                perf.yearModifiedDietz === null
                  ? 'text-zinc-500'
                  : perf.yearModifiedDietz >= 0
                  ? 'text-white'
                  : 'text-[#FF453A]'
              }`}
            >
              {perf.yearModifiedDietz !== null ? formatPct(perf.yearModifiedDietz) : 'N/D'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5 lg-num privacy-blur">
              Versato {selectedYear}: {formatEur(perf.yearInvestedEur, 0)}
            </div>
          </div>

          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Rendimento Reale (netto infl.)</div>
            <div
              className={`text-xl font-bold lg-num mt-1 ${
                realXirr === null
                  ? 'text-zinc-500'
                  : realXirr >= 0
                  ? 'text-[#30D158]'
                  : 'text-[#FF453A]'
              }`}
            >
              {realXirr !== null ? formatPct(realXirr) : 'N/D'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              Inflazione stimata {inflationInput}%/anno
            </div>
          </div>

          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Delta vs Benchmark MSCI</div>
            <div
              className={`text-xl font-bold lg-num mt-1 ${
                alphaVsBenchmark === null
                  ? 'text-zinc-500'
                  : alphaVsBenchmark >= 0
                  ? 'text-[#30D158]'
                  : 'text-[#FF453A]'
              }`}
            >
              {alphaVsBenchmark !== null ? formatPct(alphaVsBenchmark) : 'N/D'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              {iwdaPos
                ? `Tuo IWDA: ${formatPct(iwdaPos.unrealizedPnlPct)}`
                : `Target MSCI: ${benchmarkInput}%/anno`}
            </div>
          </div>
        </div>

        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={benchmarkChartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#16161b',
                  borderColor: 'rgba(255,255,255,0.14)',
                  borderRadius: '14px',
                  color: '#f4f4f5',
                }}
                itemStyle={{ color: '#f4f4f5' }}
                labelStyle={{ color: '#a1a1aa' }}
                formatter={(val: number) => `${val >= 0 ? '+' : ''}${val.toFixed(2)}%`}
              />
              <Bar dataKey="pct" name="Rendimento %" radius={[6, 6, 0, 0]} maxBarSize={44}>
                {benchmarkChartData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Asset Allocation & Ribilanciamento Target */}
      <div className="lg-card p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Scale className="h-4 w-4 text-zinc-300" />
              Asset Allocation &amp; Ribilanciamento Target
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Imposta i pesi target e scopri dove allocare il prossimo versamento per ribilanciare senza vendere
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => setMode('macro')}
                className={`lg-segmented-btn !py-1 !px-3 !text-xs ${
                  mode === 'macro' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Per Macro-Classe
              </button>
              <button
                type="button"
                onClick={() => setMode('asset')}
                className={`lg-segmented-btn !py-1 !px-3 !text-xs ${
                  mode === 'asset' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Per Singolo Asset
              </button>
            </div>
            <button
              type="button"
              onClick={handleSaveTargets}
              disabled={savingTargets}
              className="lg-btn lg-btn-primary h-8 px-3 text-xs"
            >
              <Check className="h-3.5 w-3.5" />
              {savingTargets ? 'Salvataggio...' : 'Salva Target'}
            </button>
          </div>
        </div>

        {/* Smart Deposit Input Bar */}
        <div className="lg-card-nested p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-[#30D158] shrink-0" />
            <div>
              <div className="text-xs font-semibold text-white">Prossimo versamento da ribilanciare (€)</div>
              <div className="text-[11px] text-zinc-400">
                Distribuisce il capitale solo sugli strumenti sottopeso rispetto al target
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="number"
              min="0"
              step="50"
              value={depositInput}
              onChange={(e) => setDepositInput(e.target.value)}
              className="lg-input w-28 h-9 px-3 text-sm font-semibold lg-num"
            />
            <span
              className={`text-xs lg-num px-2.5 py-1.5 rounded-xl border ${
                Math.abs(targetSum - 100) < 0.2
                  ? 'bg-[#30D158]/10 border-[#30D158]/30 text-[#30D158]'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              Somma: {targetSum.toFixed(0)}%
            </span>
            {Math.abs(targetSum - 100) >= 0.2 && (
              <button
                type="button"
                onClick={normalizeTargets}
                className="lg-btn lg-btn-secondary h-9 px-2.5 text-xs"
              >
                Normalizza 100%
              </button>
            )}
          </div>
        </div>

        {/* Allocation Rows */}
        <div className="space-y-3">
          {rebalancePlan.map((row) => {
            const isUnderweight = row.driftPct < -0.5;
            const isOverweight = row.driftPct > 0.5;
            return (
              <div key={row.id} className="lg-card-nested p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="font-semibold text-white text-sm truncate">{row.label}</span>
                    <span className="text-xs text-zinc-400 lg-num privacy-blur">
                      ({formatEur(row.currentValueEur, 0)})
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-xs lg-num text-right">
                      <span className="text-zinc-400">Attuale: </span>
                      <strong className="text-white">{row.currentPct.toFixed(1)}%</strong>
                      <span
                        className={`ml-1.5 text-[11px] ${
                          isUnderweight
                            ? 'text-amber-300'
                            : isOverweight
                            ? 'text-zinc-400'
                            : 'text-[#30D158]'
                        }`}
                      >
                        ({row.driftPct >= 0 ? '+' : ''}
                        {row.driftPct.toFixed(1)}%)
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-zinc-400">Target</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={row.targetPct}
                        onChange={(e) => updateTarget(row.id, e.target.value)}
                        className="lg-input w-16 h-8 px-2 text-xs text-right lg-num"
                      />
                      <span className="text-xs text-zinc-400">%</span>
                    </div>
                  </div>
                </div>

                {/* Progress comparison bar */}
                <div className="relative h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, row.currentPct)}%`,
                      backgroundColor: row.color,
                    }}
                  />
                  {row.targetPct > 0 && (
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-white shadow"
                      style={{ left: `${Math.min(100, row.targetPct)}%` }}
                      title={`Target ${row.targetPct}%`}
                    />
                  )}
                </div>

                {/* Suggested Deposit */}
                {depositEur > 0 && (
                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <span className="text-zinc-400">Versamento consigliato:</span>
                    {row.suggestedDepositEur >= 1 ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#30D158] lg-num">
                        <span className="privacy-blur">+{formatEur(row.suggestedDepositEur, 0)}</span>
                        <ArrowRight className="h-3 w-3 text-zinc-500" />
                        <span className="text-zinc-300 font-normal">
                          nuovo peso {row.projectedPct.toFixed(1)}%
                        </span>
                      </span>
                    ) : (
                      <span className="text-zinc-500">0 € (già a target o sovrappeso)</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
