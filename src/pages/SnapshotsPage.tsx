import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Camera, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { supabase } from '../lib/supabase';
import { formatEur, formatMonthYearLabel, formatPct, SUPPORTED_YEARS } from '../lib/financeMath';
import { LiquidSelect } from '../components/LiquidSelect';
import { EurAmount } from '../components/EurAmount';

export function SnapshotsPage() {
  const {
    userId,
    selectedYear,
    snapshots,
    activePositions,
    totalNetWorth,
    totalLiquidity,
    totalInvestmentsValue,
    totalInvestmentsCost,
    reloadAll,
  } = useFinance();
  const { toast, confirmDialog } = useFeedback();

  const [targetMonth, setTargetMonth] = useState(() => {
    const now = new Date();
    return selectedYear === now.getFullYear()
      ? now.toISOString().slice(0, 7)
      : `${selectedYear}-01`;
  });
  const [filterYear, setFilterYear] = useState<string>(() => String(selectedYear));
  const [barMode, setBarMode] = useState<'monthly' | 'annual'>('monthly');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFilterYear(String(selectedYear));
    const now = new Date();
    setTargetMonth(
      selectedYear === now.getFullYear()
        ? now.toISOString().slice(0, 7)
        : `${selectedYear}-01`,
    );
  }, [selectedYear]);

  const yearsAvailable = useMemo(() => {
    const yrs = new Set<string>(SUPPORTED_YEARS.map(String));
    for (const s of snapshots) {
      yrs.add(s.snapshot_month.slice(0, 4));
    }
    return Array.from(yrs).sort();
  }, [snapshots]);

  const filteredSnapshots = useMemo(() => {
    if (filterYear === 'ALL') return snapshots;
    return snapshots.filter((s) => s.snapshot_month.startsWith(`${filterYear}-`));
  }, [snapshots, filterYear]);

  const trendData = useMemo(
    () =>
      filteredSnapshots.map((s) => ({
        label: formatMonthYearLabel(s.snapshot_month),
        nw: Number(s.total_nw_eur),
        liquidity: Number(s.total_liquidity_eur),
        investments: Number(s.total_investments_eur),
      })),
    [filteredSnapshots],
  );

  const monthlyDeltaData = useMemo(
    () =>
      filteredSnapshots.map((snap) => {
        const globalIdx = snapshots.findIndex((x) => x.id === snap.id);
        const prev = globalIdx > 0 ? snapshots[globalIdx - 1].total_nw_eur : null;
        const delta = prev !== null ? Number((snap.total_nw_eur - prev).toFixed(2)) : 0;
        return {
          label: formatMonthYearLabel(snap.snapshot_month),
          delta,
        };
      }),
    [filteredSnapshots, snapshots],
  );

  const annualSummaryData = useMemo(() => {
    const byYear = new Map<string, { year: string; startNw: number; endNw: number; liquidity: number; investments: number }>();
    for (const s of snapshots) {
      const y = s.snapshot_month.slice(0, 4);
      const cur = byYear.get(y);
      if (!cur) {
        byYear.set(y, {
          year: y,
          startNw: Number(s.total_nw_eur),
          endNw: Number(s.total_nw_eur),
          liquidity: Number(s.total_liquidity_eur),
          investments: Number(s.total_investments_eur),
        });
      } else {
        cur.endNw = Number(s.total_nw_eur);
        cur.liquidity = Number(s.total_liquidity_eur);
        cur.investments = Number(s.total_investments_eur);
      }
    }
    return Array.from(byYear.values()).map((r) => ({
      label: r.year,
      nw: r.endNw,
      delta: Number((r.endNw - r.startNw).toFixed(2)),
    }));
  }, [snapshots]);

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
      toast({ message: `Snapshot ${targetMonth} salvato`, type: 'success' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    const targetSnap = snapshots.find((s) => s.id === id);
    const ok = await confirmDialog({
      title: 'Elimina snapshot',
      message: targetSnap
        ? `Eliminare lo snapshot di ${formatMonthYearLabel(targetSnap.snapshot_month)}?`
        : 'Eliminare questo snapshot mensile?',
      confirmLabel: 'Elimina',
      destructive: true,
    });
    if (!ok) return;
    await supabase.from('monthly_snapshots').delete().eq('id', id);
    await reloadAll();
    if (targetSnap && userId) {
      toast({
        message: `Snapshot ${formatMonthYearLabel(targetSnap.snapshot_month)} eliminato`,
        type: 'info',
        onUndo: async () => {
          await supabase.from('monthly_snapshots').upsert(
            {
              user_id: userId,
              snapshot_month: targetSnap.snapshot_month,
              total_nw_eur: targetSnap.total_nw_eur,
              total_liquidity_eur: targetSnap.total_liquidity_eur,
              total_investments_eur: targetSnap.total_investments_eur,
              total_invested_cost_eur: targetSnap.total_invested_cost_eur,
              details_json: targetSnap.details_json,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,snapshot_month' },
          );
          await reloadAll();
        },
      });
    }
  };

  const yearStats = useMemo(() => {
    const list = filteredSnapshots;
    if (list.length === 0) return null;
    const latest = list[list.length - 1];
    const firstIdx = snapshots.findIndex((s) => s.id === list[0].id);
    const baselineNw = firstIdx > 0 ? snapshots[firstIdx - 1].total_nw_eur : list[0].total_nw_eur;
    const growthEur = latest.total_nw_eur - baselineNw;
    const growthPct = baselineNw > 0 ? growthEur / baselineNw : 0;
    const avgMonthlyDelta = list.length > 0 ? growthEur / list.length : 0;
    return {
      latestNw: latest.total_nw_eur,
      growthEur,
      growthPct,
      avgMonthlyDelta,
      monthsCount: list.length,
    };
  }, [filteredSnapshots, snapshots]);

  return (
    <div className="space-y-6">
      <div className="lg-page-header">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Storico Net Worth {filterYear === 'ALL' ? 'Mensile' : filterYear}
          </h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Monitora l&apos;andamento mensile e annuale del tuo patrimonio netto
          </p>
        </div>
        <div className="lg-header-actions">
          <LiquidSelect
            value={filterYear}
            onChange={setFilterYear}
            size="sm"
            className="w-32"
            options={[
              { value: 'ALL', label: 'Tutti gli anni' },
              ...yearsAvailable.map((y) => ({ value: y, label: y })),
            ]}
          />
          <input
            type="month"
            value={targetMonth}
            onChange={(e) => setTargetMonth(e.target.value)}
            className="lg-input h-9 px-3 text-xs sm:text-sm"
          />
          <button
            type="button"
            onClick={handleSaveSnapshot}
            disabled={saving}
            className="lg-btn lg-btn-primary h-9 px-3.5 text-xs sm:text-sm"
          >
            <Camera className="h-3.5 w-3.5" />
            Salva Snapshot
          </button>
        </div>
      </div>

      {/* Period Summary KPIs (Default 2026) */}
      {yearStats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="lg-card p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Ultimo Snapshot {filterYear === 'ALL' ? '' : filterYear}
            </div>
            <div className="mt-1">
              <EurAmount value={yearStats.latestNw} className="text-xl font-bold text-white" />
            </div>
            <div className="text-xs text-zinc-500 mt-0.5">{yearStats.monthsCount} mesi registrati</div>
          </div>
          <div className="lg-card p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Crescita {filterYear === 'ALL' ? 'Complessiva' : filterYear}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <EurAmount
                value={yearStats.growthEur}
                showSign
                className={`text-xl font-bold ${
                  yearStats.growthEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                }`}
                decimalClassName="text-[0.68em] opacity-80 font-medium"
              />
              <span
                className={`text-xs font-semibold lg-num ${
                  yearStats.growthPct >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                }`}
              >
                ({formatPct(yearStats.growthPct)})
              </span>
            </div>
          </div>
          <div className="lg-card p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Variazione Media Mensile
            </div>
            <div className="mt-1">
              <EurAmount
                value={yearStats.avgMonthlyDelta}
                showSign
                className={`text-xl font-bold ${
                  yearStats.avgMonthlyDelta >= 0 ? 'text-white' : 'text-[#FF453A]'
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Monitoring Charts Row */}
      {snapshots.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="lg-card p-5">
            <h2 className="text-sm font-semibold text-white mb-4">
              Andamento Net Worth, Liquidità &amp; Investimenti
            </h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 24, left: 0, bottom: 4 }}>
                  <defs>
                    <linearGradient id="snapNwGrad" x1="0" y1="0" x2="0" y2="1">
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
                    }}
                    itemStyle={{ color: '#f4f4f5' }}
                    labelStyle={{ color: '#a1a1aa' }}
                    formatter={(val: number) => formatEur(val)}
                  />
                  <Legend
                    verticalAlign="bottom"
                    height={30}
                    iconType="circle"
                    wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="nw"
                    name="Net Worth"
                    stroke="#e4e4e7"
                    strokeWidth={2.5}
                    fill="url(#snapNwGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="investments"
                    name="Investimenti"
                    stroke="#30D158"
                    strokeWidth={2}
                    fill="transparent"
                  />
                  <Area
                    type="monotone"
                    dataKey="liquidity"
                    name="Liquidità"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    fill="transparent"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-semibold text-white">
                {barMode === 'monthly' ? 'Variazione Mensile (Δ €)' : 'Confronto Annuale Net Worth'}
              </h2>
              <div className="lg-segmented">
                <button
                  type="button"
                  onClick={() => setBarMode('monthly')}
                  className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                    barMode === 'monthly' ? 'lg-segmented-btn-active' : ''
                  }`}
                >
                  Mensile Δ
                </button>
                <button
                  type="button"
                  onClick={() => setBarMode('annual')}
                  className={`lg-segmented-btn !px-2.5 !py-1 !text-[11px] ${
                    barMode === 'annual' ? 'lg-segmented-btn-active' : ''
                  }`}
                >
                  Annuale
                </button>
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                {barMode === 'monthly' ? (
                  <BarChart data={monthlyDeltaData} margin={{ top: 8, right: 20, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="label" stroke="#71717a" fontSize={11} interval="preserveStartEnd" tickLine={false} axisLine={false} />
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
                      height={30}
                      iconType="circle"
                      wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                    />
                    <Bar dataKey="delta" name="Δ Mese (€)" radius={[6, 6, 0, 0]}>
                      {monthlyDeltaData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.delta >= 0 ? '#30D158' : '#FF453A'} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : (
                  <BarChart data={annualSummaryData} margin={{ top: 8, right: 20, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="label" stroke="#71717a" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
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
                      height={30}
                      iconType="circle"
                      wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                    />
                    <Bar dataKey="nw" name="Net Worth Fine Anno" fill="#e4e4e7" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="delta" name="Crescita nell'anno" fill="#30D158" radius={[6, 6, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Apple Wallet Card View */}
      <div className="grid grid-cols-1 gap-2.5 md:hidden">
        {filteredSnapshots.slice().reverse().map((snap) => {
          const globalIdx = snapshots.findIndex((x) => x.id === snap.id);
          const prev = globalIdx > 0 ? snapshots[globalIdx - 1].total_nw_eur : null;
          const delta = prev !== null ? snap.total_nw_eur - prev : null;
          return (
            <div key={snap.id} className="lg-card p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white text-sm capitalize">
                    {formatMonthYearLabel(snap.snapshot_month)}
                  </div>
                  {delta !== null && (
                    <span
                      className={`inline-block text-[11px] lg-num font-medium mt-0.5 ${
                        delta >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      <span className="privacy-blur">
                        {delta >= 0 ? '+' : ''}
                        {formatEur(delta)}
                      </span>{' '}
                      vs mese prec.
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="lg-num privacy-blur font-bold text-white text-base">
                    {formatEur(snap.total_nw_eur)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteSnapshot(snap.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-[#FF453A] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5 text-xs">
                <div>
                  <div className="text-[10px] text-zinc-400">Liquidità</div>
                  <div className="lg-num privacy-blur text-sky-400 font-medium">
                    {formatEur(snap.total_liquidity_eur)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-zinc-400">Investimenti</div>
                  <div className="lg-num privacy-blur text-[#30D158] font-medium">
                    {formatEur(snap.total_investments_eur)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Historical Table (Desktop) */}
      <div className="hidden md:block lg-card p-5 overflow-x-auto">
        <table className="lg-table text-sm">
          <thead>
            <tr>
              <th className="pb-3">Mese</th>
              <th className="pb-3 text-right">Liquidità</th>
              <th className="pb-3 text-right">Investimenti</th>
              <th className="pb-3 text-right">Net Worth Totale</th>
              <th className="pb-3 text-right">Δ Mese (€)</th>
              <th className="pb-3 text-right">Azioni</th>
            </tr>
          </thead>
          <tbody>
            {filteredSnapshots.map((snap) => {
              const globalIdx = snapshots.findIndex((x) => x.id === snap.id);
              const prev = globalIdx > 0 ? snapshots[globalIdx - 1].total_nw_eur : null;
              const delta = prev !== null ? snap.total_nw_eur - prev : null;
              return (
                <tr key={snap.id}>
                  <td className="py-3 font-medium text-white capitalize">
                    {formatMonthYearLabel(snap.snapshot_month)}
                  </td>
                  <td className="py-3 text-right lg-num privacy-blur text-sky-400">
                    {formatEur(snap.total_liquidity_eur)}
                  </td>
                  <td className="py-3 text-right lg-num privacy-blur text-[#30D158]">
                    {formatEur(snap.total_investments_eur)}
                  </td>
                  <td className="py-3 text-right lg-num privacy-blur font-bold text-white">
                    {formatEur(snap.total_nw_eur)}
                  </td>
                  <td
                    className={`py-3 text-right lg-num ${
                      delta === null
                        ? 'text-zinc-500'
                        : delta >= 0
                        ? 'text-[#30D158] privacy-blur'
                        : 'text-[#FF453A] privacy-blur'
                    }`}
                  >
                    {delta === null ? '—' : `${delta >= 0 ? '+' : ''}${formatEur(delta)}`}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteSnapshot(snap.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-[#FF453A] cursor-pointer"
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
