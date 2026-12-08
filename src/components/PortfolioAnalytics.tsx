import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Info,
  KeyRound,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { askPortfolioAdvisor, supabase } from '../lib/supabase';
import {
  computePortfolioPerformance,
  computeRebalancePlan,
  formatEur,
  formatPct,
  mapAssetToMacroClass,
  SUPPORTED_YEARS,
  type RebalanceInputItem,
} from '../lib/financeMath';
import {
  adaptPresetToScope,
  ALLOCATION_PRESETS,
  analyzePortfolioDataQuality,
  buildAntigravityBriefing,
  generateDynamicAdvice,
  METRICS_GLOSSARY,
} from '../lib/portfolioAdvisor';
import { LiquidSelect } from './LiquidSelect';
import type {
  AdvisorMessage,
  AllocationScope,
  InvestorObjective,
  RiskProfile,
  TargetAllocationConfig,
} from '../types/finance';

const MACRO_ORDER = [
  { key: 'Azionario', color: '#30D158' },
  { key: 'Oro & ETC', color: '#f59e0b' },
  { key: 'Crypto', color: '#a855f7' },
  { key: 'Obbligazioni & Monetario', color: '#38bdf8' },
  { key: 'Liquidità', color: '#a1a1aa' },
] as const;

const DEFAULT_MACRO_TARGETS: Record<string, number> = {
  Azionario: 65,
  'Oro & ETC': 15,
  Crypto: 5,
  'Obbligazioni & Monetario': 15,
  Liquidità: 0,
};

const ASSET_COLORS = ['#30D158', '#e4e4e7', '#38bdf8', '#f59e0b', '#a855f7', '#fb7185', '#2dd4bf'];

const QUICK_PROMPTS = [
  'Analizza come sta andando il mio portafoglio oggi',
  'Come dovrei distribuire il prossimo PAC senza vendere?',
  'Perché l’XIRR è diverso dal rendimento di IWDA?',
  'Sono in linea con il mio obiettivo Fondo Casa e Long-Term?',
];

function MetricInfoButton({
  metricId,
  onOpenGlossary,
}: {
  metricId: keyof typeof METRICS_GLOSSARY;
  onOpenGlossary: (focusId: string) => void;
}) {
  const item = METRICS_GLOSSARY[metricId];
  return (
    <button
      type="button"
      onClick={() => onOpenGlossary(metricId)}
      title={`${item.acronym}: ${item.short}`}
      aria-label={`Spiegazione ${item.acronym}`}
      className="inline-flex items-center justify-center text-zinc-500 hover:text-white transition cursor-pointer"
    >
      <Info className="h-3.5 w-3.5" />
    </button>
  );
}

export function PortfolioAnalytics() {
  const {
    userId,
    selectedYear,
    setSelectedYear,
    settings,
    assetGoals,
    assets,
    activePositions,
    housePositions,
    longTermPositions,
    assetPrices,
    assetTransactions,
    snapshots,
    pacPlans,
    totalNetWorth,
    totalInvestmentsValue,
    totalLiquidity,
    houseBankTotal,
    houseFundTotal,
    reloadAll,
  } = useFinance();
  const { toast, confirmDialog } = useFeedback();

  const savedCfg = settings?.target_allocation_json;
  const initialScope: AllocationScope =
    savedCfg?.scope === 'house' || savedCfg?.scope === 'total' || savedCfg?.scope === 'long_term'
      ? savedCfg.scope
      : 'long_term';
  const initialObjective: InvestorObjective =
    !savedCfg?.objective || savedCfg.objective === 'hybrid' ? 'long_term' : savedCfg.objective;

  const [mode, setMode] = useState<'macro' | 'asset'>(savedCfg?.mode ?? 'macro');
  const [scope, setScope] = useState<AllocationScope>(initialScope);
  const [objective, setObjective] = useState<InvestorObjective>(initialObjective);
  const [riskProfile, setRiskProfile] = useState<RiskProfile>(savedCfg?.riskProfile ?? 'bilanciato');
  const [horizonInput, setHorizonInput] = useState<string>(String(savedCfg?.horizonYears ?? 10));
  const horizonYears = useMemo(() => {
    const parsed = parseInt(horizonInput, 10);
    if (!Number.isFinite(parsed)) return 1;
    return Math.max(1, Math.min(35, parsed));
  }, [horizonInput]);
  const [activeStrategyLabel, setActiveStrategyLabel] = useState<string>(
    savedCfg?.activeStrategyLabel ?? '',
  );
  const [showPresets, setShowPresets] = useState(false);
  const allocationCardRef = useRef<HTMLDivElement | null>(null);

  const [macroTargets, setMacroTargets] = useState<Record<string, number>>(() => ({
    ...DEFAULT_MACRO_TARGETS,
    ...(savedCfg?.macroTargets ?? {}),
  }));
  const [assetTargets, setAssetTargets] = useState<Record<string, number>>(
    () => savedCfg?.assetTargets ?? {},
  );
  const [savingTargets, setSavingTargets] = useState(false);

  // Glossary modal
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [glossaryFocus, setGlossaryFocus] = useState<string | null>(null);

  // AI Coach Chat state
  const [chatMessages, setChatMessages] = useState<AdvisorMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [geminiKey, setGeminiKey] = useState<string>(
    () => localStorage.getItem('nw-gemini-key') ?? '',
  );
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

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

  // Load persisted chat history from Supabase
  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from('advisor_messages')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(50)
      .then(({ data }) => {
        if (active && data) setChatMessages(data as AdvisorMessage[]);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, sendingChat]);

  const objectiveOptions = useMemo(() => {
    const opts = assetGoals.map((g) => ({
      value: g.slug,
      label: g.label,
    }));
    if (opts.length === 0) {
      opts.push(
        { value: 'long_term', label: 'Long-Term' },
        { value: 'house', label: 'Fondo Casa' },
      );
    }
    if (!opts.some((o) => o.value === 'total')) {
      opts.push({ value: 'total', label: 'Totale (Patrimonio Completo)' });
    }
    return opts;
  }, [assetGoals]);

  const objectiveLabel = useMemo(
    () => objectiveOptions.find((o) => o.value === objective)?.label ?? objective,
    [objectiveOptions, objective],
  );

  const scopedPositions = useMemo(() => {
    if (scope === 'long_term') return longTermPositions;
    if (scope === 'house') return housePositions;
    return activePositions;
  }, [scope, longTermPositions, housePositions, activePositions]);

  // Initialize default asset targets proportionally if empty
  useEffect(() => {
    if (scopedPositions.length === 0) return;
    if (Object.keys(assetTargets).length === 0) {
      const init: Record<string, number> = {};
      const total = scopedPositions.reduce((a, p) => a + p.marketValueEur, 0);
      scopedPositions.forEach((p) => {
        init[p.asset.id] =
          total > 0
            ? Math.round((p.marketValueEur / total) * 100)
            : Math.round(100 / scopedPositions.length);
      });
      setAssetTargets(init);
    }
  }, [scopedPositions, assetTargets]);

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

  // Automatic Data Quality & XIRR Diagnostics
  const diagnostics = useMemo(
    () =>
      analyzePortfolioDataQuality({
        assets,
        activePositions,
        assetPrices,
        assetTransactions,
        perf,
      }),
    [assets, activePositions, assetPrices, assetTransactions, perf],
  );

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
    () => [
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

  // Build Rebalance input items respecting selected scope
  const includeLiquidity = scope === 'total' || scope === 'house';
  const scopedLiquidity =
    scope === 'house' ? houseBankTotal : scope === 'total' ? totalLiquidity : 0;
  const visibleMacros = useMemo(
    () => (includeLiquidity ? MACRO_ORDER : MACRO_ORDER.filter((m) => m.key !== 'Liquidità')),
    [includeLiquidity],
  );

  const rebalanceInputs: RebalanceInputItem[] = useMemo(() => {
    if (mode === 'macro') {
      const sums = new Map<string, number>();
      for (const m of visibleMacros) sums.set(m.key, 0);
      for (const pos of scopedPositions) {
        const cls = mapAssetToMacroClass(pos.asset.asset_type, pos.asset.name);
        sums.set(cls, (sums.get(cls) ?? 0) + pos.marketValueEur);
      }
      if (includeLiquidity) sums.set('Liquidità', scopedLiquidity);

      return visibleMacros.map((m) => ({
        id: m.key,
        label: m.key,
        color: m.color,
        currentValueEur: sums.get(m.key) ?? 0,
        targetPct: Number(macroTargets[m.key] ?? 0),
      }));
    }

    return scopedPositions.map((pos, idx) => ({
      id: pos.asset.id,
      label: pos.asset.name,
      color: ASSET_COLORS[idx % ASSET_COLORS.length],
      currentValueEur: pos.marketValueEur,
      targetPct: Number(assetTargets[pos.asset.id] ?? 0),
    }));
  }, [mode, visibleMacros, scopedPositions, includeLiquidity, scopedLiquidity, macroTargets, assetTargets]);

  const targetSum = useMemo(
    () => rebalanceInputs.reduce((acc, i) => acc + (Number.isFinite(i.targetPct) ? i.targetPct : 0), 0),
    [rebalanceInputs],
  );

  const depositEur = parseFloat(depositInput.replace(',', '.')) || 0;
  const rebalancePlan = useMemo(
    () => computeRebalancePlan(rebalanceInputs, depositEur),
    [rebalanceInputs, depositEur],
  );

  const houseGoal = settings?.house_goal_eur ?? 35000;
  const nwGoal = settings?.nw_goal_eur ?? 100000;

  const dynamicAdvice = useMemo(
    () =>
      generateDynamicAdvice({
        objective,
        objectiveLabel,
        riskProfile,
        horizonYears,
        scope,
        totalNetWorth,
        totalLiquidity,
        houseFundTotal,
        houseGoal,
        rebalancePlan,
        depositEur,
      }),
    [
      objective,
      objectiveLabel,
      riskProfile,
      horizonYears,
      scope,
      totalNetWorth,
      totalLiquidity,
      houseFundTotal,
      houseGoal,
      rebalancePlan,
      depositEur,
    ],
  );

  const updateTarget = (id: string, val: string) => {
    const num = Math.max(0, Math.min(100, parseFloat(val.replace(',', '.')) || 0));
    if (mode === 'macro') {
      setMacroTargets((prev) => ({ ...prev, [id]: num }));
    } else {
      setAssetTargets((prev) => ({ ...prev, [id]: num }));
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = ALLOCATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setMode('macro');
    setMacroTargets(adaptPresetToScope(preset.targets, includeLiquidity));
    setActiveStrategyLabel(preset.name);
    setShowPresets(false);
    toast({ message: `Preset "${preset.name}" applicato`, type: 'info', durationMs: 2600 });
  };

  const applyDynamicStrategy = () => {
    setMode('macro');
    setScope(dynamicAdvice.recommendedScope);
    setMacroTargets(dynamicAdvice.recommendedTargets);
    setActiveStrategyLabel(dynamicAdvice.strategyTitle);
    setShowPresets(false);
    allocationCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast({
      message: 'Strategia applicata nel pannello Asset Allocation sopra',
      type: 'success',
      durationMs: 3200,
    });
  };

  const handleScopeChange = (nextScope: AllocationScope) => {
    setScope(nextScope);
    if (mode === 'macro') {
      setMacroTargets((prev) =>
        adaptPresetToScope(prev, nextScope === 'total' || nextScope === 'house'),
      );
    }
  };

  const normalizeTargets = () => {
    if (targetSum <= 0) return;
    if (mode === 'macro') {
      const next: Record<string, number> = { ...macroTargets };
      let running = 0;
      visibleMacros.forEach((m, idx) => {
        const raw = Number(macroTargets[m.key] ?? 0);
        if (idx === visibleMacros.length - 1) {
          next[m.key] = Math.max(0, Number((100 - running).toFixed(1)));
        } else {
          const scaled = Number(((raw / targetSum) * 100).toFixed(1));
          next[m.key] = scaled;
          running += scaled;
        }
      });
      if (!includeLiquidity) next['Liquidità'] = 0;
      setMacroTargets(next);
    } else {
      const next: Record<string, number> = {};
      let running = 0;
      scopedPositions.forEach((pos, idx) => {
        const raw = Number(assetTargets[pos.asset.id] ?? 0);
        if (idx === scopedPositions.length - 1) {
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
        scope,
        objective,
        riskProfile,
        horizonYears,
        activeStrategyLabel: activeStrategyLabel || undefined,
        macroTargets,
        assetTargets,
      };
      const { error } = await supabase.from('user_settings').upsert({
        user_id: userId,
        nw_goal_eur: nwGoal,
        house_goal_eur: houseGoal,
        target_allocation_json: payload,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      await reloadAll();
      toast({ message: 'Strategia e target salvati sul cloud', type: 'success' });
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Errore salvataggio target',
        type: 'error',
      });
    } finally {
      setSavingTargets(false);
    }
  };

  const openGlossary = (focusId: string | null = null) => {
    setGlossaryFocus(focusId);
    setGlossaryOpen(true);
  };

  const liveBriefing = useMemo(
    () =>
      buildAntigravityBriefing({
        selectedYear,
        objective,
        objectiveLabel,
        riskProfile,
        horizonYears,
        scope,
        totalNetWorth,
        totalLiquidity,
        totalInvestmentsValue,
        houseFundTotal,
        houseGoal,
        nwGoal,
        perf,
        activePositions,
        pacPlans,
        rebalancePlan,
        depositEur,
        diagnostics,
      }),
    [
      selectedYear,
      objective,
      objectiveLabel,
      riskProfile,
      horizonYears,
      scope,
      totalNetWorth,
      totalLiquidity,
      totalInvestmentsValue,
      houseFundTotal,
      houseGoal,
      nwGoal,
      perf,
      activePositions,
      pacPlans,
      rebalancePlan,
      depositEur,
      diagnostics,
    ],
  );

  const handleCopyBriefing = async () => {
    try {
      await navigator.clipboard.writeText(liveBriefing);
      toast({
        message: 'Briefing copiato! Incollalo nella chat Antigravity per un aggiornamento istantaneo.',
        type: 'success',
      });
    } catch {
      toast({ message: 'Impossibile accedere agli appunti del browser.', type: 'error' });
    }
  };

  const handleSendChat = async (textOverride?: string) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text || sendingChat || !userId) return;

    const optimisticUserMsg: AdvisorMessage = {
      id: `tmp-${Date.now()}`,
      user_id: userId,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticUserMsg]);
    if (!textOverride) setChatInput('');
    setSendingChat(true);

    try {
      const res = await askPortfolioAdvisor({
        message: text,
        contextSummary: liveBriefing,
        userApiKey: geminiKey.trim() || undefined,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          user_id: userId,
          role: 'assistant',
          content: res.reply,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      const e = err as Error & { code?: string };
      setChatMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      if (e.code === 'MISSING_API_KEY') {
        setShowKeyBox(true);
        toast({
          message: 'Inserisci una Gemini API Key gratuita (o usa "Copia Briefing per Antigravity")',
          type: 'info',
        });
      } else {
        toast({ message: e.message || 'Errore nella risposta AI', type: 'error' });
      }
    } finally {
      setSendingChat(false);
    }
  };

  const handleSaveGeminiKey = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('nw-gemini-key', geminiKey.trim());
    setShowKeyBox(false);
    toast({
      message: geminiKey.trim()
        ? 'Gemini API Key salvata localmente nel browser'
        : 'Gemini API Key rimossa',
      type: 'success',
    });
  };

  const handleClearChat = async () => {
    if (!userId || chatMessages.length === 0) return;
    const ok = await confirmDialog({
      title: 'Pulisci cronologia chat',
      message: 'Vuoi cancellare tutti i messaggi salvati con il Coach AI?',
      confirmLabel: 'Pulisci',
      destructive: true,
    });
    if (!ok) return;
    await supabase.from('advisor_messages').delete().eq('user_id', userId);
    setChatMessages([]);
    toast({ message: 'Cronologia chat azzerata', type: 'info' });
  };

  return (
    <div className="space-y-6">
      {/* 1. Performance Storica (XIRR / MWR & TWR) + Benchmark + Diagnostica */}
      <div className="lg-card p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#30D158]" />
              Performance Pesata nel Tempo &amp; Benchmark ({selectedYear})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              XIRR annualizzato (MWR) sui tuoi flussi reali, rendimento {selectedYear} (TWR) e controllo automatico qualità dati
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openGlossary(null)}
              className="lg-btn lg-btn-secondary h-8 px-3 text-xs"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Guida Metriche
            </button>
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
                className="lg-input w-14 h-8 px-2 text-xs text-center lg-num"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <span>Infl. %</span>
              <input
                type="number"
                step="0.1"
                value={inflationInput}
                onChange={(e) => setInflationInput(e.target.value)}
                className="lg-input w-14 h-8 px-2 text-xs text-center lg-num"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="lg-card-nested p-3.5">
            <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
              <span>XIRR Annualizzato (MWR)</span>
              <MetricInfoButton metricId="xirr" onOpenGlossary={openGlossary} />
            </div>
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
            <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
              <span>Rendimento {selectedYear} (TWR)</span>
              <MetricInfoButton metricId="twr" onOpenGlossary={openGlossary} />
            </div>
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
            <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
              <span>Rendimento Reale</span>
              <MetricInfoButton metricId="realReturn" onOpenGlossary={openGlossary} />
            </div>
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
            <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
              <span>Delta vs Benchmark MSCI</span>
              <MetricInfoButton metricId="benchmark" onOpenGlossary={openGlossary} />
            </div>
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
                ? `Tuo IWDA (PMC): ${formatPct(iwdaPos.unrealizedPnlPct)}`
                : `Target MSCI: ${benchmarkInput}%/anno`}
            </div>
          </div>
        </div>

        {/* Automatic Data Quality & XIRR Diagnostics */}
        <div className="lg-card-nested p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-[#30D158] shrink-0" />
            <span>Controllo Qualità Dati &amp; Perché l&apos;XIRR ha questo valore</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">{diagnostics.xirrExplanation}</p>
          {diagnostics.issues.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
              {diagnostics.issues.map((issue, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                    issue.severity === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                      : 'bg-white/[0.03] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  <AlertTriangle
                    className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${
                      issue.severity === 'warning' ? 'text-amber-300' : 'text-zinc-400'
                    }`}
                  />
                  <div>
                    <div className="font-semibold text-white">{issue.title}</div>
                    <div className="text-[11px] opacity-90 mt-0.5">{issue.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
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

      {/* 2. Asset Allocation, Famous Presets & Scope Toggle */}
      <div ref={allocationCardRef} className="lg-card p-5 space-y-5 scroll-mt-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Scale className="h-4 w-4 text-zinc-300" />
              Asset Allocation &amp; Ribilanciamento Target
              <MetricInfoButton metricId="rebalance" onOpenGlossary={openGlossary} />
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Visualizza la strategia attiva e scopri esattamente dove allocare il prossimo versamento senza vendere
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => handleScopeChange('long_term')}
                className={`lg-segmented-btn !py-1 !px-2.5 !text-xs ${
                  scope === 'long_term' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Long-Term
              </button>
              <button
                type="button"
                onClick={() => handleScopeChange('house')}
                className={`lg-segmented-btn !py-1 !px-2.5 !text-xs ${
                  scope === 'house' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Fondo Casa
              </button>
              <button
                type="button"
                onClick={() => handleScopeChange('total')}
                className={`lg-segmented-btn !py-1 !px-2.5 !text-xs ${
                  scope === 'total' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Totale
              </button>
            </div>
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => setMode('macro')}
                className={`lg-segmented-btn !py-1 !px-2.5 !text-xs ${
                  mode === 'macro' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Macro-Classi
              </button>
              <button
                type="button"
                onClick={() => setMode('asset')}
                className={`lg-segmented-btn !py-1 !px-2.5 !text-xs ${
                  mode === 'asset' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                Singoli Asset
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowPresets((v) => !v)}
              className={`lg-btn lg-btn-secondary h-8 px-3 text-xs ${
                showPresets ? '!border-white/25 !text-white' : ''
              }`}
            >
              Preset Celebri
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showPresets ? 'rotate-180' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={handleSaveTargets}
              disabled={savingTargets}
              className="lg-btn lg-btn-primary h-8 px-3 text-xs"
            >
              <Check className="h-3.5 w-3.5" />
              {savingTargets ? 'Salvataggio...' : 'Salva Strategia'}
            </button>
          </div>
        </div>

        {/* Active Strategy Summary Banner */}
        {activeStrategyLabel && (
          <div className="rounded-2xl border border-[#30D158]/25 bg-[#30D158]/[0.07] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#30D158]">
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Strategia attiva: {activeStrategyLabel}</span>
              </div>
              {depositEur > 0 && (
                <div className="text-[11px] text-zinc-300">
                  {rebalancePlan.some((r) => r.suggestedDepositEur >= 1)
                    ? `Cosa fare ora (${formatEur(depositEur, 0)}): ${rebalancePlan
                        .filter((r) => r.suggestedDepositEur >= 1)
                        .sort((a, b) => b.suggestedDepositEur - a.suggestedDepositEur)
                        .map((r) => `${r.label} +${formatEur(r.suggestedDepositEur, 0)}`)
                        .join(' • ')}`
                    : 'Portafoglio già perfettamente allineato ai target di questa strategia.'}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveStrategyLabel('')}
              className="self-end sm:self-center text-zinc-400 hover:text-white p-1 rounded-lg transition cursor-pointer shrink-0"
              title="Nascondi banner strategia"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Collapsible Famous Presets Drawer (hidden by default) */}
        {showPresets && (
          <div className="lg-card-nested p-3.5 space-y-2.5 lg-animate-pop">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Preset Celebri di Asset Allocation (applica in 1 click)
              </div>
              <button
                type="button"
                onClick={() => setShowPresets(false)}
                className="text-zinc-500 hover:text-white transition cursor-pointer"
                aria-label="Chiudi menu preset"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ALLOCATION_PRESETS.map((preset) => {
                const isRecommended = dynamicAdvice.recommendedPresetId === preset.id;
                const previewTargets = adaptPresetToScope(preset.targets, includeLiquidity);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left transition hover:border-white/25 hover:bg-white/[0.04] cursor-pointer space-y-1.5 ${
                      isRecommended ? '!border-[#30D158]/35' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white text-xs sm:text-sm truncate">
                        {preset.name}
                      </span>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                          isRecommended
                            ? 'bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30'
                            : 'bg-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {isRecommended ? 'Consigliato' : preset.badge}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {preset.author} • {preset.horizon}
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {Object.entries(previewTargets)
                        .filter(([, pct]) => pct > 0)
                        .map(([k, pct]) => (
                          <span
                            key={k}
                            className="text-[10px] lg-num px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-300"
                          >
                            {k.split(' ')[0]} {pct}%
                          </span>
                        ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Smart Deposit Input Bar */}
        <div className="lg-card-nested p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-[#30D158] shrink-0" />
            <div>
              <div className="text-xs font-semibold text-white">Prossimo versamento da ribilanciare (€)</div>
              <div className="text-[11px] text-zinc-400">
                Categoria attiva:{' '}
                <strong className="text-zinc-200">
                  {scope === 'long_term'
                    ? 'Long-Term (solo investimenti Long-Term)'
                    : scope === 'house'
                    ? 'Fondo Casa (asset + conti taggati Casa)'
                    : 'Totale (tutti gli investimenti + liquidità)'}
                </strong>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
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

      {/* 3. Advisor Dinamico per Obiettivo + Chat AI & Briefing Antigravity */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: Dynamic Objective Advisor */}
        <div className="lg:col-span-2 lg-card p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Compass className="h-4 w-4 text-zinc-300" />
              Piano Dinamico per Obiettivo
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Adatta i consigli automatici al tuo orizzonte e al profilo di rischio
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Obiettivo Principale</label>
              <LiquidSelect
                value={objective}
                onChange={(v) => setObjective(v)}
                size="xs"
                options={objectiveOptions}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Rischio</label>
                <LiquidSelect
                  value={riskProfile}
                  onChange={(v) => setRiskProfile(v as RiskProfile)}
                  size="xs"
                  options={[
                    { value: 'prudente', label: 'Prudente' },
                    { value: 'bilanciato', label: 'Bilanciato' },
                    { value: 'dinamico', label: 'Dinamico' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Orizzonte (anni)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={horizonInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
                    setHorizonInput(cleaned);
                  }}
                  onBlur={() => {
                    const parsed = parseInt(horizonInput, 10);
                    const clamped = Number.isFinite(parsed)
                      ? Math.max(1, Math.min(35, parsed))
                      : 1;
                    setHorizonInput(String(clamped));
                  }}
                  placeholder="10"
                  className="lg-input w-full h-[30px] px-2.5 text-xs lg-num"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={applyDynamicStrategy}
            className="lg-btn lg-btn-primary w-full h-9 text-xs justify-center"
          >
            <ArrowUp className="h-3.5 w-3.5" />
            Applica strategia nel pannello sopra
          </button>

          <div className="space-y-2.5 pt-1">
            {dynamicAdvice.actions.map((item, idx) => (
              <div key={idx} className="lg-card-nested p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wider ${
                      item.tone === 'positive'
                        ? 'text-[#30D158]'
                        : item.tone === 'warning'
                        ? 'text-amber-300'
                        : 'text-zinc-400'
                    }`}
                  >
                    {item.tag}
                  </span>
                </div>
                <div className="text-xs sm:text-sm font-semibold text-white">{item.title}</div>
                <p className="text-xs text-zinc-400 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: AI Portfolio Coach Chat + 1-Click Antigravity Briefing */}
        <div className="lg:col-span-3 lg-card p-5 flex flex-col justify-between gap-4 min-h-[460px]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#30D158]" />
                  AI Portfolio Coach &amp; Ponte Antigravity
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Legge in tempo reale il tuo portafoglio, XIRR e obiettivi • Cronologia salvata su cloud
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyBriefing}
                  className="lg-btn lg-btn-secondary h-8 px-2.5 text-xs"
                  title="Copia snapshot completo per incollarlo nella chat Antigravity"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copia per Antigravity
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeyBox((v) => !v)}
                  className={`p-2 rounded-xl border transition cursor-pointer ${
                    showKeyBox || geminiKey
                      ? 'bg-white/10 border-white/20 text-white'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white'
                  }`}
                  title="Configura Gemini API Key personale (gratuita)"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
                {chatMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-zinc-400 hover:text-[#FF453A] cursor-pointer"
                    title="Pulisci chat"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {showKeyBox && (
              <form
                onSubmit={handleSaveGeminiKey}
                className="lg-card-nested p-3 space-y-2 border border-white/15 lg-animate-pop"
              >
                <div className="text-xs font-medium text-white">
                  Gemini API Key (gratuita da Google AI Studio)
                </div>
                <p className="text-[11px] text-zinc-400">
                  Salvata solo nel tuo dispositivo (oppure configurabile come secret `GEMINI_API_KEY` su Supabase). In alternativa usa sempre il tasto &ldquo;Copia per Antigravity&rdquo;.
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    placeholder="AIza..."
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    className="lg-input flex-1 h-8 px-2.5 text-xs font-mono"
                  />
                  <button type="submit" className="lg-btn lg-btn-primary h-8 px-3 text-xs">
                    Salva
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Chat Thread */}
          <div
            ref={chatScrollRef}
            className="flex-1 max-h-[340px] overflow-y-auto space-y-3 pr-1 py-1"
          >
            {chatMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-6 space-y-3">
                <p className="text-xs text-zinc-400 max-w-md">
                  Fai una domanda sui tuoi investimenti, sul ribilanciamento o sul Fondo Casa. Oppure tocca uno spunto rapido qui sotto:
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSendChat(q)}
                      disabled={sendingChat}
                      className="lg-chip-btn !text-[11px] !py-1.5"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-white text-zinc-950 font-medium rounded-br-sm'
                        : 'lg-card-nested text-zinc-200 rounded-bl-sm'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))
            )}
            {sendingChat && (
              <div className="flex justify-start">
                <div className="lg-card-nested rounded-2xl px-3.5 py-2.5 text-xs text-zinc-400 animate-pulse">
                  Analisi del portafoglio in corso...
                </div>
              </div>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="flex items-center gap-2 pt-2 border-t border-white/[0.06]"
          >
            <input
              type="text"
              placeholder="Chiedi al Coach AI (es. conviene mettere 500 € su IWDA?)"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={sendingChat}
              className="lg-input flex-1 h-10 px-3.5 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={sendingChat || !chatInput.trim()}
              className="lg-btn lg-btn-primary h-10 px-4 text-xs sm:text-sm shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Invia
            </button>
          </form>
        </div>
      </div>

      {/* Glossary / Metrics Explanation Modal */}
      {glossaryOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setGlossaryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-sheet w-full sm:max-w-2xl max-h-[86vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#30D158]" />
                  Guida alle Metriche Finanziarie
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Significato pratico di ogni acronimo utilizzato in NW Danilo
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGlossaryOpen(false)}
                className="lg-modal-close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              {Object.values(METRICS_GLOSSARY).map((item) => {
                const isFocused = glossaryFocus === item.id;
                return (
                  <div
                    key={item.id}
                    className={`lg-card-nested p-4 space-y-1.5 transition ${
                      isFocused ? '!border-white/35 bg-white/[0.06]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white/10 text-white">
                        {item.acronym}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-zinc-100">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{item.short}</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">{item.detail}</p>
                    <div className="text-[11px] text-[#30D158] bg-[#30D158]/10 border border-[#30D158]/20 rounded-lg px-2.5 py-1.5">
                      Esempio: {item.example}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
