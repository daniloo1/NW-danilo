import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Calculator,
  Car,
  CheckCircle2,
  Flag,
  Plane,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import {
  formatEur,
  simulatePacProjection,
  type SimulationMilestone,
} from '../lib/financeMath';

type PresetType = string;

const MILESTONE_COLORS = ['#38bdf8', '#f59e0b', '#a855f7', '#fb7185', '#2dd4bf', '#30D158'];
const STORAGE_KEY = 'nw-sim-milestones-v1';

interface MilestoneDraft extends Omit<SimulationMilestone, 'year' | 'amountEur' | 'postMonthlyContribution'> {
  yearInput: string;
  amountInput: string;
  postMonthlyInput: string;
}

function loadSavedMilestones(houseGoal: number, defaultPostPac: number): MilestoneDraft[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MilestoneDraft[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore corrupted localStorage
  }
  return [
    {
      id: 'ms-house',
      name: 'Acquisto Casa',
      yearInput: '3',
      amountInput: String(houseGoal),
      postMonthlyInput: String(defaultPostPac),
      color: '#38bdf8',
      enabled: true,
    },
  ];
}

export function PacSimulator({
  activeScope,
  strategyExpectedReturnPct,
  strategyHorizonYears,
  strategyLabel,
  strategyScopeLabel,
}: {
  activeScope?: string;
  strategyExpectedReturnPct?: number;
  strategyHorizonYears?: number;
  strategyLabel?: string;
  strategyScopeLabel?: string;
} = {}) {
  const { toast } = useFeedback();
  const {
    settings,
    assetGoals,
    activePositions,
    bankAccounts,
    houseFundTotal,
    housePacMonthly,
    longTermValue,
    longTermPacMonthly,
    totalNetWorth,
    pacPlans,
  } = useFinance();

  const houseGoal = settings?.house_goal_eur ?? 35000;
  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const totalPacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);

  const [preset, setPreset] = useState<PresetType>(activeScope ?? 'total');
  const [userEdited, setUserEdited] = useState(false);

  const projectButtons = useMemo(() => {
    const dynamicGoals =
      assetGoals.length > 0
        ? assetGoals.map((g) => ({ slug: g.slug, label: g.label, color: g.color }))
        : [
            { slug: 'long_term', label: 'Long-Term', color: '#30D158' },
            { slug: 'house', label: 'Fondo Casa', color: '#38bdf8' },
          ];
    return [...dynamicGoals, { slug: 'total', label: 'Patrimonio Totale', color: '#e4e4e7' }];
  }, [assetGoals]);

  const getActualForPreset = (p: PresetType) => {
    if (p === 'total') {
      return {
        capital: Math.round(totalNetWorth),
        monthly: Math.round(totalPacMonthly),
        extra: 3500,
        rate: '5.5',
        yrs: 10,
        target: nwGoal,
      };
    }
    if (p === 'house') {
      const g = assetGoals.find((x) => x.slug === 'house');
      return {
        capital: Math.round(houseFundTotal),
        monthly: Math.round(housePacMonthly),
        extra: 2500,
        rate: '3.2',
        yrs: 4,
        target: g?.target_eur ? Number(g.target_eur) : houseGoal,
      };
    }
    if (p === 'long_term') {
      const g = assetGoals.find((x) => x.slug === 'long_term');
      return {
        capital: Math.round(longTermValue),
        monthly: Math.round(longTermPacMonthly),
        extra: 1500,
        rate: '7.0',
        yrs: 15,
        target: g?.target_eur ? Number(g.target_eur) : nwGoal,
      };
    }
    // Custom dynamic project tag from Impostazioni
    const goalObj = assetGoals.find((x) => x.slug === p);
    const taggedAssets = activePositions.filter(
      (pos) => (pos.asset.goal_tag ?? pos.asset.bucket ?? 'long_term') === p,
    );
    const taggedBanks = bankAccounts.filter((b) => (b.goal_tag ?? b.bucket) === p);
    const cap =
      taggedAssets.reduce((a, pos) => a + pos.marketValueEur, 0) +
      taggedBanks.reduce((a, b) => a + Number(b.current_balance), 0);
    const taggedAssetIds = new Set(taggedAssets.map((pos) => pos.asset.id));
    const pac = pacPlans
      .filter((plan) => plan.is_active && taggedAssetIds.has(plan.asset_id))
      .reduce((a, plan) => a + Number(plan.monthly_amount_eur), 0);
    return {
      capital: Math.round(cap),
      monthly: Math.round(pac),
      extra: 1000,
      rate: '6.0',
      yrs: 10,
      target: goalObj?.target_eur ? Number(goalObj.target_eur) : 25000,
    };
  };

  const actualDefaults = getActualForPreset(preset);

  const [initialCapital, setInitialCapital] = useState<string>(() =>
    String(actualDefaults.capital),
  );
  const [monthlyPac, setMonthlyPac] = useState<string>(() =>
    String(actualDefaults.monthly),
  );
  const [annualExtra, setAnnualExtra] = useState<string>(String(actualDefaults.extra));
  const [annualReturnPct, setAnnualReturnPct] = useState<string>(actualDefaults.rate);
  const [years, setYears] = useState<number>(actualDefaults.yrs);
  const [targetAmount, setTargetAmount] = useState<string>(String(actualDefaults.target));
  const [showRealValue, setShowRealValue] = useState<boolean>(false);

  // Scalable Multi-Milestone Planner
  const [milestones, setMilestones] = useState<MilestoneDraft[]>(() =>
    loadSavedMilestones(houseGoal, Math.round(longTermPacMonthly || totalPacMonthly || 500)),
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(milestones));
    } catch {
      // ignore storage quota errors
    }
  }, [milestones]);

  // Sync simulator preset when user selects a project card at the top (unless manually customized)
  useEffect(() => {
    if (!activeScope || userEdited) return;
    if (activeScope !== preset) {
      setPreset(activeScope);
      const d = getActualForPreset(activeScope);
      setInitialCapital(String(d.capital));
      setMonthlyPac(String(d.monthly));
      setAnnualExtra(String(d.extra));
      setAnnualReturnPct(d.rate);
      setYears(d.yrs);
      setTargetAmount(String(d.target));
    }
  }, [activeScope]);

  const applyStrategyParams = () => {
    if (strategyExpectedReturnPct === undefined) return;
    setUserEdited(true);
    setAnnualReturnPct(strategyExpectedReturnPct.toFixed(1));
    const appliedYears =
      strategyHorizonYears && strategyHorizonYears >= 1 && strategyHorizonYears <= 30
        ? strategyHorizonYears
        : years;
    setYears(appliedYears);
    toast({
      message: `Importati rendimento (~${strategyExpectedReturnPct.toFixed(1)}%/anno) e orizzonte (${appliedYears} anni) dalla strategia ${strategyLabel || strategyScopeLabel || 'attiva sopra'}`,
      type: 'success',
      durationMs: 3200,
    });
  };

  // Keep synced with live effective portfolio values unless manually edited
  useEffect(() => {
    if (userEdited) return;
    const d = getActualForPreset(preset);
    setInitialCapital(String(d.capital));
    setMonthlyPac(String(d.monthly));
    setTargetAmount(String(d.target));
  }, [
    preset,
    userEdited,
    houseFundTotal,
    housePacMonthly,
    longTermValue,
    longTermPacMonthly,
    totalNetWorth,
    totalPacMonthly,
    houseGoal,
    nwGoal,
  ]);

  const applyPreset = (next: PresetType) => {
    setPreset(next);
    setUserEdited(false);
    const d = getActualForPreset(next);
    setInitialCapital(String(d.capital));
    setMonthlyPac(String(d.monthly));
    setAnnualExtra(String(d.extra));
    setAnnualReturnPct(d.rate);
    setYears(d.yrs);
    setTargetAmount(String(d.target));
  };

  const addMilestone = (template?: { name: string; year: number; amount: number }) => {
    const color = MILESTONE_COLORS[milestones.length % MILESTONE_COLORS.length];
    const defaultYear = Math.min(years, template?.year ?? Math.min(years, 5));
    setMilestones((prev) => [
      ...prev,
      {
        id: `ms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: template?.name ?? `Obiettivo ${prev.length + 1}`,
        yearInput: String(defaultYear),
        amountInput: String(template?.amount ?? 10000),
        postMonthlyInput: '',
        color,
        enabled: true,
      },
    ]);
  };

  const updateMilestone = (id: string, patch: Partial<MilestoneDraft>) => {
    setMilestones((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const removeMilestone = (id: string) => {
    setMilestones((prev) => prev.filter((m) => m.id !== id));
  };

  const normalizedMilestones: SimulationMilestone[] = useMemo(
    () =>
      milestones.map((m) => {
        const parsedYr = parseInt(m.yearInput, 10);
        const yr = Number.isFinite(parsedYr) ? Math.max(1, Math.min(years, parsedYr)) : 1;
        const amt = Math.max(0, parseFloat(m.amountInput.replace(',', '.')) || 0);
        const postTrim = m.postMonthlyInput.trim();
        const postVal =
          postTrim === ''
            ? null
            : Math.max(0, parseFloat(postTrim.replace(',', '.')) || 0);
        return {
          id: m.id,
          name: m.name.trim() || 'Milestone',
          year: yr,
          amountEur: amt,
          postMonthlyContribution: postVal,
          color: m.color,
          enabled: m.enabled,
        };
      }),
    [milestones, years],
  );

  const hasActiveMilestones = normalizedMilestones.some((m) => m.enabled && m.amountEur > 0);

  const sim = useMemo(
    () =>
      simulatePacProjection({
        initialCapital: parseFloat(initialCapital) || 0,
        monthlyContribution: parseFloat(monthlyPac) || 0,
        annualExtra: parseFloat(annualExtra) || 0,
        annualReturnPct: parseFloat(annualReturnPct) || 0,
        years,
        targetAmount: parseFloat(targetAmount) || 0,
        inflationPct: 2.2,
        scenarioSpreadPct: 2.0,
        estimatedTaxRatePct: preset === 'house' ? 13 : 26,
        milestones: normalizedMilestones,
      }),
    [
      initialCapital,
      monthlyPac,
      annualExtra,
      annualReturnPct,
      years,
      targetAmount,
      preset,
      normalizedMilestones,
    ],
  );

  const chartData = useMemo(
    () =>
      sim.points.map((pt) => {
        const flat: Record<string, number | string | undefined> = {
          yearIndex: pt.yearIndex,
          yearFloat: pt.yearFloat,
          label: pt.label,
          contributed: pt.contributed,
          value: pt.value,
          realValue: pt.realValue,
          baselineValue: pt.baselineValue,
          gain: pt.gain,
        };
        const branches = showRealValue ? pt.milestoneRealBranches : pt.milestoneBranches;
        if (branches) {
          for (const [id, val] of Object.entries(branches)) {
            flat[`branch_${id}`] = val;
          }
        }
        return flat;
      }),
    [sim.points, showRealValue],
  );

  return (
    <div className="space-y-6">
      <div className="lg-card p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#30D158]" />
              Simulatore &ldquo;Cosa succede se...&rdquo; &amp; Milestone Planner
            </h2>
            <p className="text-xs text-zinc-400">
              Capitale iniziale e PAC precompilati dai tuoi dati reali (effettivo attuale:{' '}
              <strong className="text-zinc-200 lg-num privacy-blur">
                {formatEur(actualDefaults.capital, 0)}
              </strong>
              )
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="lg-segmented flex-wrap">
              {projectButtons.map((btn) => {
                const isActive = preset === btn.slug;
                return (
                  <button
                    key={btn.slug}
                    type="button"
                    onClick={() => applyPreset(btn.slug)}
                    className={`lg-segmented-btn ${isActive ? 'lg-segmented-btn-active' : ''}`}
                    style={
                      isActive && btn.slug !== 'total'
                        ? {
                            backgroundColor: `${btn.color}26`,
                            borderColor: `${btn.color}66`,
                            color: '#ffffff',
                          }
                        : undefined
                    }
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: btn.color }}
                    />
                    {btn.label}
                  </button>
                );
              })}
            </div>
            {strategyExpectedReturnPct !== undefined && strategyExpectedReturnPct > 0 && (
              <button
                type="button"
                onClick={applyStrategyParams}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold bg-[#30D158]/12 border border-[#30D158]/30 text-[#30D158] hover:bg-[#30D158]/20 transition cursor-pointer"
                title={`Copia nel simulatore il rendimento atteso (~${strategyExpectedReturnPct.toFixed(1)}%/anno) e l'orizzonte (${strategyHorizonYears ?? years} anni) della strategia "${strategyLabel || strategyScopeLabel || 'attiva'}" configurata sopra`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Importa da {strategyScopeLabel ?? 'Studio'} (~{strategyExpectedReturnPct.toFixed(1)}%/a
                  {strategyHorizonYears ? ` • ${strategyHorizonYears}a` : ''})
                </span>
              </button>
            )}
            {userEdited && (
              <button
                type="button"
                onClick={() => applyPreset(preset)}
                className="lg-btn lg-btn-secondary px-3 py-1.5 text-xs"
                title="Ripristina valori effettivi"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Usa effettivo
              </button>
            )}
          </div>
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Capitale iniziale (€)</label>
            <input
              type="number"
              inputMode="decimal"
              value={initialCapital}
              onChange={(e) => {
                setUserEdited(true);
                setInitialCapital(e.target.value);
              }}
              className="lg-input w-full px-3 py-2 text-sm lg-num"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">PAC mensile (€)</label>
            <input
              type="number"
              inputMode="decimal"
              value={monthlyPac}
              onChange={(e) => {
                setUserEdited(true);
                setMonthlyPac(e.target.value);
              }}
              className="lg-input w-full px-3 py-2 text-sm lg-num"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Extra Tredicesima/anno (€)</label>
            <input
              type="number"
              inputMode="decimal"
              value={annualExtra}
              onChange={(e) => {
                setUserEdited(true);
                setAnnualExtra(e.target.value);
              }}
              className="lg-input w-full px-3 py-2 text-sm lg-num"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Rendimento annuo (%)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              value={annualReturnPct}
              onChange={(e) => {
                setUserEdited(true);
                setAnnualReturnPct(e.target.value);
              }}
              className="lg-input w-full px-3 py-2 text-sm lg-num"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Orizzonte: {years} anni</label>
            <input
              type="range"
              min={1}
              max={30}
              value={years}
              onChange={(e) => {
                setUserEdited(true);
                setYears(Number(e.target.value));
              }}
              className="w-full accent-zinc-200 mt-3 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Target (€)</label>
            <input
              type="number"
              inputMode="decimal"
              value={targetAmount}
              onChange={(e) => {
                setUserEdited(true);
                setTargetAmount(e.target.value);
              }}
              className="lg-input w-full px-3 py-2 text-sm lg-num"
            />
          </div>
        </div>

        {/* Scalable Multi-Milestone Planner */}
        <div className="rounded-2xl border border-sky-500/25 bg-sky-500/[0.04] p-4 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-xl bg-sky-500/20 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
                <Flag className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-semibold text-white">
                  Milestone Planner: Eventi Futuri &amp; Impatto sul Patrimonio
                </div>
                <div className="text-[11px] text-zinc-400">
                  Aggiungi e personalizza tutte le spese importanti (Casa, Auto, Viaggi) e vedi come regge il patrimonio
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => addMilestone({ name: 'Auto Nuova', year: Math.min(years, 4), amount: 18000 })}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl text-[11px] font-medium bg-amber-500/12 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition cursor-pointer"
              >
                <Car className="h-3 w-3" />
                + Auto
              </button>
              <button
                type="button"
                onClick={() => addMilestone({ name: 'Viaggio Grande', year: Math.min(years, 2), amount: 5000 })}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl text-[11px] font-medium bg-purple-500/12 border border-purple-500/30 text-purple-300 hover:bg-purple-500/20 transition cursor-pointer"
              >
                <Plane className="h-3 w-3" />
                + Viaggio
              </button>
              <button
                type="button"
                onClick={() => addMilestone()}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-xl text-xs font-semibold bg-sky-500/20 border border-sky-400/40 text-sky-200 hover:bg-sky-500/30 transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuova Milestone
              </button>
            </div>
          </div>

          {milestones.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 py-6 text-center text-xs text-zinc-400">
              Nessuna milestone inserita. Aggiungi Casa, Auto o un altro obiettivo con i pulsanti qui sopra.
            </div>
          ) : (
            <div className="space-y-2.5">
              {milestones.map((ms) => (
                <div
                  key={ms.id}
                  className={`rounded-xl border p-3 transition ${
                    ms.enabled
                      ? 'bg-black/30 border-white/[0.12]'
                      : 'bg-black/15 border-white/[0.05] opacity-60'
                  }`}
                >
                  <div className="grid grid-cols-12 gap-2.5 items-end">
                    <div className="col-span-12 sm:col-span-4">
                      <label className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: ms.color }}
                        />
                        Nome Milestone
                      </label>
                      <input
                        type="text"
                        value={ms.name}
                        onChange={(e) => updateMilestone(ms.id, { name: e.target.value })}
                        placeholder="Es. Acquisto Casa"
                        className="lg-input w-full h-9 px-3 text-xs sm:text-sm font-medium"
                      />
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                        Anno (1–{years})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={ms.yearInput}
                        onChange={(e) =>
                          updateMilestone(ms.id, {
                            yearInput: e.target.value.replace(/[^0-9]/g, '').slice(0, 2),
                          })
                        }
                        onBlur={() => {
                          const p = parseInt(ms.yearInput, 10);
                          const clamped = Number.isFinite(p) ? Math.max(1, Math.min(years, p)) : 1;
                          updateMilestone(ms.id, { yearInput: String(clamped) });
                        }}
                        className="lg-input w-full h-9 px-2.5 text-xs sm:text-sm text-center lg-num"
                      />
                    </div>

                    <div className="col-span-8 sm:col-span-2">
                      <label className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                        Uscita (€)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={ms.amountInput}
                        onChange={(e) => updateMilestone(ms.id, { amountInput: e.target.value })}
                        className="lg-input w-full h-9 px-2.5 text-xs sm:text-sm lg-num"
                      />
                    </div>

                    <div className="col-span-8 sm:col-span-2">
                      <label className="block text-[10px] uppercase tracking-wider text-zinc-400 mb-1">
                        PAC dopo (€/m)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        placeholder="Invariato"
                        value={ms.postMonthlyInput}
                        onChange={(e) =>
                          updateMilestone(ms.id, { postMonthlyInput: e.target.value })
                        }
                        className="lg-input w-full h-9 px-2.5 text-xs sm:text-sm lg-num"
                      />
                    </div>

                    <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateMilestone(ms.id, { enabled: !ms.enabled })}
                        className={`h-9 px-2.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                          ms.enabled
                            ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                            : 'bg-white/[0.04] border-white/[0.08] text-zinc-400'
                        }`}
                      >
                        {ms.enabled ? 'Attiva' : 'Pausa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMilestone(ms.id)}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-xl bg-white/[0.04] border border-white/[0.08] text-zinc-400 hover:text-[#FF453A] transition cursor-pointer shrink-0"
                        title="Elimina milestone"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Coverage Summary Chips per Active Milestone */}
          {sim.milestoneSummaries.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {sim.milestoneSummaries.map((s) => (
                <div
                  key={`${s.id}-${s.year}`}
                  className="rounded-xl bg-black/35 border border-white/[0.08] px-3.5 py-2.5 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-white flex items-center gap-1.5 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: s.color ?? '#38bdf8' }}
                      />
                      {s.name} (Anno {s.year})
                    </span>
                    {s.covered ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158] shrink-0" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    )}
                  </div>
                  <div
                    className={`text-xs font-bold lg-num ${
                      s.covered ? 'text-[#30D158]' : 'text-amber-300'
                    }`}
                  >
                    {s.covered
                      ? `Coperto 100% • Residuo ${formatEur(s.balanceAfter, 0)}`
                      : `Mancano ${formatEur(s.shortfallEur, 0)}`}
                  </div>
                  <div className="text-[11px] text-zinc-500 lg-num privacy-blur">
                    Prima: {formatEur(s.balanceBefore, 0)} → Uscita -{formatEur(s.amountEur ?? 0, 0)}
                  </div>
                </div>
              ))}
              <div className="rounded-xl bg-black/35 border border-sky-500/25 px-3.5 py-2.5 space-y-0.5">
                <div className="text-[11px] text-sky-300 font-semibold">
                  Impatto Totale a {years} anni
                </div>
                <div className="text-xs font-bold text-white lg-num privacy-blur">
                  Con Milestone: {formatEur(sim.finalValue, 0)}
                </div>
                <div className="text-[11px] text-zinc-400 lg-num privacy-blur">
                  Senza Milestone: {formatEur(sim.baselineFinalValue, 0)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Result KPIs + Real Value Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRealValue((v) => !v)}
              className={`h-8 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                showRealValue
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              {showRealValue ? '✓ Potere d’acquisto reale (-2,2%/a)' : 'Valore Nominale (attiva netto inflazione)'}
            </button>
          </div>
          <div className="text-[11px] text-zinc-400 lg-num privacy-blur">
            Netto tasse stimato ({preset === 'house' ? '~13%' : '26%'}):{' '}
            <strong className="text-zinc-200">{formatEur(sim.netAfterTaxFinalValue, 0)}</strong>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">
              {showRealValue ? 'Valore Reale Oggi' : 'Valore Finale'} ({years} anni)
            </div>
            <div className="text-lg font-bold text-white lg-num privacy-blur mt-0.5">
              {formatEur(showRealValue ? sim.realFinalValue : sim.finalValue, 0)}
            </div>
            {!showRealValue && (
              <div className="text-[10px] text-zinc-400 lg-num privacy-blur mt-0.5">
                Range: {formatEur(sim.pessimisticFinalValue, 0)} – {formatEur(sim.optimisticFinalValue, 0)}
              </div>
            )}
          </div>
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Capitale Netto Versato</div>
            <div className="text-lg font-bold text-zinc-200 lg-num privacy-blur mt-0.5">
              {formatEur(sim.totalContributed, 0)}
            </div>
          </div>
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Interessi / Rendimento</div>
            <div className="text-lg font-bold text-[#30D158] lg-num privacy-blur mt-0.5">
              +{formatEur(sim.totalGain, 0)}
            </div>
          </div>
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Raggiungimento Target</div>
            <div className="text-lg font-bold text-white lg-num mt-0.5">
              {sim.monthsToTarget === null
                ? `Oltre ${years} anni`
                : sim.monthsToTarget === 0
                ? 'Già raggiunto!'
                : `${sim.monthsToTarget} mesi (${(sim.monthsToTarget / 12).toFixed(1)} anni)`}
            </div>
          </div>
        </div>

        {/* Projection Area Chart */}
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 22, right: 12, left: 0, bottom: 4 }}>
              <defs>
                <linearGradient id="simValGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#30D158" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#30D158" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis
                dataKey="yearFloat"
                type="number"
                domain={[0, years]}
                ticks={Array.from({ length: years + 1 }, (_, i) => i)}
                tickFormatter={(v) => (v === 0 ? 'Oggi' : `Anno ${v}`)}
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#16161b',
                  borderColor: 'rgba(255,255,255,0.14)',
                  borderRadius: '14px',
                  color: '#f4f4f5',
                }}
                labelStyle={{ color: '#a1a1aa' }}
                labelFormatter={(val) => {
                  const num = Number(val);
                  if (num === 0) return 'Oggi';
                  const rounded = Math.round(num);
                  return num < rounded ? `Anno ${rounded} (prima dell'uscita)` : `Anno ${rounded}`;
                }}
                formatter={(val: number) => formatEur(val, 0)}
              />
              {sim.milestoneSummaries.map((s, idx) => (
                <ReferenceLine
                  key={`ref-${s.id}-${s.year}`}
                  x={s.year}
                  stroke={s.color ?? '#38bdf8'}
                  strokeDasharray="4 4"
                  strokeWidth={1.75}
                  label={{
                    value: `${s.name} (-${formatEur(s.amountEur ?? 0, 0)})`,
                    position: 'insideTopRight',
                    dy: sim.milestoneSummaries.length > 1 && idx % 2 === 1 ? 14 : 0,
                    fill: s.color ?? '#7dd3fc',
                    fontSize: 10,
                  }}
                />
              ))}
              {sim.milestoneSummaries.map((s) => (
                <Area
                  key={`branch-${s.id}-${s.year}`}
                  type="linear"
                  dataKey={`branch_${s.id}`}
                  name={`Senza ${s.name}`}
                  stroke={s.color ?? '#38bdf8'}
                  strokeDasharray="4 4"
                  strokeWidth={1.75}
                  fill="transparent"
                  connectNulls={false}
                />
              ))}
              <Area
                type="linear"
                dataKey={showRealValue ? 'realValue' : 'value'}
                name={
                  showRealValue
                    ? 'Valore Reale (netto infl.)'
                    : hasActiveMilestones
                    ? 'Con Milestone (Base)'
                    : 'Valore Stimato (Base)'
                }
                stroke="#30D158"
                strokeWidth={2.5}
                fill="url(#simValGrad)"
              />
              <Area
                type="linear"
                dataKey="contributed"
                name="Totale Versato"
                stroke="#a1a1aa"
                strokeWidth={1.5}
                fill="transparent"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
