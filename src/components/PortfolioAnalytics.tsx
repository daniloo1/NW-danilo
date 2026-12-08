import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Compass,
  Copy,
  ExternalLink,
  Info,
  KeyRound,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import {
  askPortfolioAdvisor,
  supabase,
  testPortfolioAdvisorConnection,
} from '../lib/supabase';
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
  computeFinancialHealthCheck,
  DEFAULT_INVESTOR_PROFILE,
  distributeMacroTargetsToAssets,
  estimateStrategyMetrics,
  generateDynamicAdvice,
  isCoreDiversifiedAsset,
  JUSTETF_CATALOG,
  METRICS_GLOSSARY,
  type StrategyStyle,
} from '../lib/portfolioAdvisor';
import { LiquidSelect } from './LiquidSelect';
import { ChatMarkdown } from './ChatMarkdown';
import type {
  AdvisorMessage,
  AllocationScope,
  InvestorObjective,
  InvestorProfile,
  RiskProfile,
  ScopeStrategyState,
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

function getPresetRiskStyle(badge: string) {
  switch (badge) {
    case 'Dinamico':
      return {
        card: 'border-rose-500/30 bg-rose-500/[0.06] hover:border-rose-400/55 hover:bg-rose-500/[0.1]',
        badge: 'bg-rose-500/15 text-rose-300 border border-rose-500/30',
        dot: 'bg-rose-400',
      };
    case 'Bilanciato':
      return {
        card: 'border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400/55 hover:bg-amber-500/[0.1]',
        badge: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
        dot: 'bg-amber-400',
      };
    case 'Difensivo':
      return {
        card: 'border-teal-500/30 bg-teal-500/[0.06] hover:border-teal-400/55 hover:bg-teal-500/[0.1]',
        badge: 'bg-teal-500/15 text-teal-300 border border-teal-500/30',
        dot: 'bg-teal-400',
      };
    default:
      // Prudente
      return {
        card: 'border-sky-500/30 bg-sky-500/[0.06] hover:border-sky-400/55 hover:bg-sky-500/[0.1]',
        badge: 'bg-sky-500/15 text-sky-300 border border-sky-500/30',
        dot: 'bg-sky-400',
      };
  }
}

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

export function PortfolioAnalytics({
  section = 'all',
}: {
  section?: 'top' | 'performance' | 'all';
} = {}) {
  const showTop = section === 'all' || section === 'top';
  const showPerformance = section === 'all' || section === 'performance';
  const {
    userId,
    selectedYear,
    setSelectedYear,
    settings,
    assetGoals,
    assets,
    activePositions,
    bankAccounts,
    expenses,
    incomes,
    assetPrices,
    assetTransactions,
    snapshots,
    pacPlans,
    totalNetWorth,
    totalInvestmentsValue,
    totalLiquidity,
    operationalLiquidityTotal,
    houseFundTotal,
    reloadAll,
  } = useFinance();
  const { toast, confirmDialog } = useFeedback();

  const savedCfg = settings?.target_allocation_json;
  const scopeOptions = useMemo(() => {
    const dynamicGoals =
      assetGoals.length > 0
        ? assetGoals.map((g) => ({
            slug: g.slug,
            label: g.label,
            color: g.color,
          }))
        : [
            { slug: 'long_term', label: 'Long-Term', color: '#30D158' },
            { slug: 'house', label: 'Fondo Casa', color: '#38bdf8' },
          ];
    return [...dynamicGoals, { slug: 'total', label: 'Totale', color: '#e4e4e7' }];
  }, [assetGoals]);

  const initialScope: AllocationScope =
    savedCfg?.scope && savedCfg.scope !== 'investments' ? savedCfg.scope : 'long_term';
  const initialObjective: InvestorObjective =
    !savedCfg?.objective || savedCfg.objective === 'hybrid' ? 'long_term' : savedCfg.objective;

  const [mode, setMode] = useState<'macro' | 'asset'>(savedCfg?.mode ?? 'macro');
  const [scope, setScope] = useState<AllocationScope>(initialScope);
  const [objective, setObjective] = useState<InvestorObjective>(initialObjective);
  const [riskProfile, setRiskProfile] = useState<RiskProfile>(savedCfg?.riskProfile ?? 'bilanciato');
  const [stylePreference, setStylePreference] = useState<StrategyStyle>('gold');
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
  const [showJustEtf, setShowJustEtf] = useState(true);
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [investorProfile, setInvestorProfile] = useState<InvestorProfile>(() => ({
    ...DEFAULT_INVESTOR_PROFILE,
    ...(savedCfg?.investorProfile ?? {}),
  }));
  const [strategiesByScope, setStrategiesByScope] = useState<Record<string, ScopeStrategyState>>(
    () => savedCfg?.strategiesByScope ?? {},
  );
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
  const [geminiTier, setGeminiTier] = useState<'fast' | 'pro'>(() =>
    localStorage.getItem('nw-gemini-tier') === 'pro' ? 'pro' : 'fast',
  );
  const [lastUsedModel, setLastUsedModel] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestResult, setKeyTestResult] = useState<{ ok: boolean; text: string } | null>(null);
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

  const activeScopeObj = useMemo(
    () => scopeOptions.find((s) => s.slug === scope) ?? scopeOptions[0],
    [scopeOptions, scope],
  );
  const activeScopeLabel = activeScopeObj?.label ?? scope;

  const scopedPositions = useMemo(() => {
    if (scope === 'total') return activePositions;
    return activePositions.filter(
      (p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === scope,
    );
  }, [scope, activePositions]);

  const scopedLiquidity = useMemo(() => {
    if (scope === 'total') return totalLiquidity;
    return bankAccounts
      .filter((b) => (b.goal_tag ?? b.bucket) === scope)
      .reduce((acc, b) => acc + Number(b.current_balance), 0);
  }, [scope, totalLiquidity, bankAccounts]);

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
  const includeLiquidity = scope === 'total' || scope === 'house' || scopedLiquidity > 0;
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

  const strategyMetrics = useMemo(
    () => estimateStrategyMetrics(macroTargets),
    [macroTargets],
  );

  // Personalized Financial Health Check based on real expenses, incomes, liquidity, and investorProfile
  const healthChecks = useMemo(() => {
    const yearPrefix = `${selectedYear}-`;
    const yrExps = expenses.filter((e) => e.expense_date.startsWith(yearPrefix));
    const activeExpMonths = new Set(yrExps.map((e) => e.expense_date.slice(0, 7))).size;
    const avgMonthlyExpenses =
      activeExpMonths > 0
        ? yrExps.reduce((a, e) => a + Number(e.amount), 0) / activeExpMonths
        : 900;

    const yrIncs = incomes.filter((i) => i.year === selectedYear && i.entry_type === 'salary');
    const activeIncMonths = new Set(yrIncs.map((i) => i.month)).size;
    const avgMonthlyIncome =
      activeIncMonths > 0
        ? yrIncs.reduce((a, i) => a + Number(i.amount), 0) / activeIncMonths
        : 0;

    const pacMonthly = pacPlans
      .filter((p) => p.is_active)
      .reduce((a, p) => a + Number(p.monthly_amount_eur), 0);

    return computeFinancialHealthCheck({
      profile: investorProfile,
      avgMonthlyExpenses,
      avgMonthlyIncome,
      operationalLiquidity: operationalLiquidityTotal,
      totalLiquidity,
      pacMonthly,
      activePositions,
      macroTargets,
    });
  }, [
    selectedYear,
    expenses,
    incomes,
    pacPlans,
    investorProfile,
    operationalLiquidityTotal,
    totalLiquidity,
    activePositions,
    macroTargets,
  ]);

  // Missing macro classes when viewing Singoli Asset
  const missingMacroClasses = useMemo(
    () => distributeMacroTargetsToAssets(macroTargets, scopedPositions).missingMacroClasses,
    [macroTargets, scopedPositions],
  );

  const posById = useMemo(
    () => new Map(scopedPositions.map((p) => [p.asset.id, p])),
    [scopedPositions],
  );

  const dynamicAdvice = useMemo(
    () =>
      generateDynamicAdvice({
        objective: scope,
        objectiveLabel: activeScopeLabel,
        riskProfile,
        horizonYears,
        stylePreference,
        scope,
        totalNetWorth,
        totalLiquidity,
        houseFundTotal,
        houseGoal,
        rebalancePlan,
        depositEur,
      }),
    [
      activeScopeLabel,
      riskProfile,
      horizonYears,
      stylePreference,
      scope,
      totalNetWorth,
      totalLiquidity,
      houseFundTotal,
      houseGoal,
      rebalancePlan,
      depositEur,
    ],
  );

  // Match curated JustETF recommendations against user's active positions (split into Owned vs Missing)
  const { ownedEtfs, missingEtfs } = useMemo(() => {
    const enriched = JUSTETF_CATALOG.map((etf) => {
      const ownedPos = activePositions.find((p) => {
        const hay = `${p.asset.name} ${p.asset.ticker_yahoo}`.toUpperCase();
        return etf.matchKeywords.some((kw) => hay.includes(kw.toUpperCase()));
      });
      const classTargetPct = Number(macroTargets[etf.macroClass] ?? 0);
      return {
        ...etf,
        ownedPos: ownedPos ?? null,
        classTargetPct,
      };
    });
    const owned = enriched
      .filter((e) => Boolean(e.ownedPos))
      .sort((a, b) => (b.ownedPos?.marketValueEur ?? 0) - (a.ownedPos?.marketValueEur ?? 0));
    const missing = enriched
      .filter((e) => !e.ownedPos)
      .sort((a, b) => b.classTargetPct - a.classTargetPct);
    return { ownedEtfs: owned, missingEtfs: missing };
  }, [activePositions, macroTargets]);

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
    const adaptedMacro = adaptPresetToScope(preset.targets, includeLiquidity);
    const { assetTargets: propagatedAssets } = distributeMacroTargetsToAssets(
      adaptedMacro,
      scopedPositions,
    );
    setMacroTargets(adaptedMacro);
    setAssetTargets(propagatedAssets);
    setActiveStrategyLabel(preset.name);
    setStrategiesByScope((prev) => ({
      ...prev,
      [scope]: {
        riskProfile,
        horizonYears,
        stylePreference,
        activeStrategyLabel: preset.name,
        macroTargets: adaptedMacro,
        assetTargets: propagatedAssets,
      },
    }));
    setShowPresets(false);
    toast({
      message: `Preset "${preset.name}" applicato su Macro-Classi e Singoli Asset`,
      type: 'info',
      durationMs: 2800,
    });
  };

  const applyDynamicStrategy = () => {
    const nextMacro = dynamicAdvice.recommendedTargets;
    const { assetTargets: propagatedAssets } = distributeMacroTargetsToAssets(
      nextMacro,
      scopedPositions,
    );
    setObjective(scope);
    setMacroTargets(nextMacro);
    setAssetTargets(propagatedAssets);
    setActiveStrategyLabel(dynamicAdvice.strategyTitle);
    setStrategiesByScope((prev) => ({
      ...prev,
      [scope]: {
        riskProfile,
        horizonYears,
        stylePreference,
        activeStrategyLabel: dynamicAdvice.strategyTitle,
        macroTargets: nextMacro,
        assetTargets: propagatedAssets,
      },
    }));
    setShowPresets(false);
    toast({
      message: `Pesi ideali applicati su Macro-Classi e Singoli Asset`,
      type: 'success',
      durationMs: 3000,
    });
  };

  const handleScopeChange = (nextScope: AllocationScope) => {
    // Save current scope strategy state before switching
    const updatedMap: Record<string, ScopeStrategyState> = {
      ...strategiesByScope,
      [scope]: {
        riskProfile,
        horizonYears,
        stylePreference,
        activeStrategyLabel: activeStrategyLabel || undefined,
        macroTargets,
        assetTargets,
      },
    };
    setStrategiesByScope(updatedMap);
    setScope(nextScope);
    setObjective(nextScope);

    const nextPositions =
      nextScope === 'total'
        ? activePositions
        : activePositions.filter(
            (p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === nextScope,
          );
    const nextLiq =
      nextScope === 'total'
        ? totalLiquidity
        : bankAccounts
            .filter((b) => (b.goal_tag ?? b.bucket) === nextScope)
            .reduce((acc, b) => acc + Number(b.current_balance), 0);
    const nextIncLiq = nextScope === 'total' || nextScope === 'house' || nextLiq > 0;

    const savedForNext = updatedMap[nextScope];
    if (savedForNext) {
      setRiskProfile(savedForNext.riskProfile);
      setHorizonInput(String(savedForNext.horizonYears));
      if (savedForNext.stylePreference) {
        setStylePreference(savedForNext.stylePreference as StrategyStyle);
      }
      setActiveStrategyLabel(savedForNext.activeStrategyLabel ?? '');
      setMacroTargets(savedForNext.macroTargets);
      setAssetTargets(savedForNext.assetTargets);
    } else {
      const adapted = adaptPresetToScope(macroTargets, nextIncLiq);
      const { assetTargets: propagated } = distributeMacroTargetsToAssets(adapted, nextPositions);
      setMacroTargets(adapted);
      setAssetTargets(propagated);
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
      const nextStrategiesByScope: Record<string, ScopeStrategyState> = {
        ...strategiesByScope,
        [scope]: {
          riskProfile,
          horizonYears,
          stylePreference,
          activeStrategyLabel: activeStrategyLabel || undefined,
          macroTargets,
          assetTargets,
        },
      };
      const payload: TargetAllocationConfig = {
        mode,
        scope,
        objective,
        riskProfile,
        horizonYears,
        activeStrategyLabel: activeStrategyLabel || undefined,
        macroTargets,
        assetTargets,
        investorProfile,
        strategiesByScope: nextStrategiesByScope,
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
        objectiveLabel: activeScopeLabel,
        riskProfile,
        horizonYears,
        investorProfile,
        healthChecks,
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
      activeScopeLabel,
      riskProfile,
      horizonYears,
      investorProfile,
      healthChecks,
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
    setChatError(null);
    if (!textOverride) setChatInput('');
    setSendingChat(true);

    try {
      const res = await askPortfolioAdvisor({
        message: text,
        contextSummary: liveBriefing,
        userApiKey: geminiKey.trim() || undefined,
        tier: geminiTier,
      });
      if (res.usedModel) setLastUsedModel(res.usedModel);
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
      const errText = e.message || 'Errore nella risposta AI';
      setChatError(errText);
      if (e.code === 'MISSING_API_KEY') {
        setShowKeyBox(true);
        toast({
          message: 'Inserisci una Gemini API Key (o usa "Copia per Antigravity")',
          type: 'info',
        });
      } else {
        toast({ message: errText, type: 'error' });
      }
    } finally {
      setSendingChat(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingKey(true);
    setKeyTestResult(null);
    try {
      const res = await testPortfolioAdvisorConnection({
        userApiKey: geminiKey.trim() || undefined,
        tier: geminiTier,
      });
      setLastUsedModel(res.selectedModel);
      setKeyTestResult({
        ok: true,
        text: `Connesso! Modello attivo: ${res.selectedModel} (${res.availableModels.length} modelli disponibili)`,
      });
    } catch (err) {
      setKeyTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Test connessione fallito',
      });
    } finally {
      setTestingKey(false);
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
      {showPerformance && (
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
      )}

      {showTop && (
      <>
      {/* 1b. Profilo Personale & Check Salute Finanziaria */}
      <div className="lg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#30D158]" />
              Profilo Personale &amp; Check Salute Finanziaria
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Età {investorProfile.age} anni • Reddito {investorProfile.incomeStability} • Emergenza target {investorProfile.emergencyMonthsTarget} mesi • Max drawdown -{investorProfile.maxDrawdownComfort}%
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowProfileEditor((v) => !v)}
            className="lg-btn lg-btn-secondary h-8 px-3 text-xs shrink-0"
          >
            {showProfileEditor ? 'Chiudi Profilo' : 'Personalizza Profilo'}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showProfileEditor ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {showProfileEditor && (
          <div className="lg-card-nested p-4 grid grid-cols-2 lg:grid-cols-4 gap-3 lg-animate-pop">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Età (anni)</label>
              <input
                type="number"
                min={18}
                max={85}
                value={investorProfile.age}
                onChange={(e) =>
                  setInvestorProfile((p) => ({
                    ...p,
                    age: Math.max(18, Math.min(85, Number(e.target.value) || 28)),
                  }))
                }
                className="lg-input w-full h-9 px-3 text-xs lg-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Stabilità Reddito</label>
              <LiquidSelect
                value={investorProfile.incomeStability}
                onChange={(v) =>
                  setInvestorProfile((p) => ({
                    ...p,
                    incomeStability: v as InvestorProfile['incomeStability'],
                  }))
                }
                size="xs"
                options={[
                  { value: 'fisso', label: 'Dipendente / Fisso' },
                  { value: 'misto', label: 'Misto / Bonus' },
                  { value: 'variabile', label: 'P.IVA / Variabile' },
                ]}
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Mesi Emergenza Target</label>
              <input
                type="number"
                min={1}
                max={24}
                value={investorProfile.emergencyMonthsTarget}
                onChange={(e) =>
                  setInvestorProfile((p) => ({
                    ...p,
                    emergencyMonthsTarget: Math.max(1, Math.min(24, Number(e.target.value) || 6)),
                  }))
                }
                className="lg-input w-full h-9 px-3 text-xs lg-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Calo Max Sopportabile</label>
              <LiquidSelect
                value={String(investorProfile.maxDrawdownComfort)}
                onChange={(v) =>
                  setInvestorProfile((p) => ({
                    ...p,
                    maxDrawdownComfort: Number(v) as InvestorProfile['maxDrawdownComfort'],
                  }))
                }
                size="xs"
                options={[
                  { value: '10', label: 'Prudente (max -10%)' },
                  { value: '20', label: 'Equilibrato (max -20%)' },
                  { value: '35', label: 'Aggressivo (max -35%)' },
                ]}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {healthChecks.map((hc) => (
            <div
              key={hc.id}
              className={`rounded-2xl border p-3.5 space-y-1 ${
                hc.status === 'ok'
                  ? 'border-[#30D158]/25 bg-[#30D158]/[0.05]'
                  : hc.status === 'warning'
                  ? 'border-amber-500/30 bg-amber-500/[0.06]'
                  : 'border-[#FF453A]/30 bg-[#FF453A]/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-zinc-300">{hc.label}</span>
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    hc.status === 'ok'
                      ? 'bg-[#30D158]'
                      : hc.status === 'warning'
                      ? 'bg-amber-400'
                      : 'bg-[#FF453A]'
                  }`}
                />
              </div>
              <div
                className={`text-sm font-bold lg-num ${
                  hc.status === 'ok'
                    ? 'text-[#30D158]'
                    : hc.status === 'warning'
                    ? 'text-amber-300'
                    : 'text-[#FF453A]'
                }`}
              >
                {hc.value}
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">{hc.advice}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Asset Allocation, Integrated Strategy Builder & Risk-Colored Presets */}
      <div ref={allocationCardRef} className="lg-card p-5 space-y-5 scroll-mt-6">
        {/* Tier 1: Title + Primary / Secondary Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Scale className="h-4 w-4 text-zinc-300" />
              Asset Allocation &amp; Ribilanciamento Target
              <MetricInfoButton metricId="rebalance" onOpenGlossary={openGlossary} />
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Configura la strategia per categoria, confronta i pesi e ribilancia il prossimo versamento senza vendere
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPresets((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                showPresets
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/18'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Preset Celebri
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showPresets ? 'rotate-180' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={handleSaveTargets}
              disabled={savingTargets}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold bg-[#30D158] hover:bg-[#3be065] text-zinc-950 transition cursor-pointer disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {savingTargets ? 'Salvataggio...' : 'Salva Strategia'}
            </button>
          </div>
        </div>

        {/* Tier 2: Prominent Scalable Project Category Selector & View Mode */}
        <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 shrink-0">
              Progetto / Categoria
            </span>
            <div className="lg-segmented flex-wrap !p-1">
              {scopeOptions.map((opt) => {
                const isActive = scope === opt.slug;
                return (
                  <button
                    key={opt.slug}
                    type="button"
                    onClick={() => handleScopeChange(opt.slug)}
                    className={`lg-segmented-btn !py-1.5 !px-3.5 !text-xs sm:!text-[13px] font-semibold ${
                      isActive ? 'lg-segmented-btn-active' : ''
                    }`}
                    style={
                      isActive && opt.slug !== 'total'
                        ? {
                            backgroundColor: `${opt.color}28`,
                            borderColor: `${opt.color}70`,
                            color: '#ffffff',
                          }
                        : undefined
                    }
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: opt.color }}
                    />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Vista
            </span>
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => setMode('macro')}
                className={`lg-segmented-btn !py-1.5 !px-3 !text-xs ${
                  mode === 'macro'
                    ? '!bg-purple-500/20 !text-purple-200 !border-purple-400/35'
                    : ''
                }`}
              >
                Macro-Classi
              </button>
              <button
                type="button"
                onClick={() => setMode('asset')}
                className={`lg-segmented-btn !py-1.5 !px-3 !text-xs ${
                  mode === 'asset'
                    ? '!bg-purple-500/20 !text-purple-200 !border-purple-400/35'
                    : ''
                }`}
              >
                Singoli Asset
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Famous Presets Drawer (color-coded by risk) */}
        {showPresets && (
          <div className="lg-card-nested p-4 space-y-3 lg-animate-pop">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Preset Celebri per Livello di Rischio (applica in 1 click)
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
                const riskStyle = getPresetRiskStyle(preset.badge);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer space-y-1.5 ${riskStyle.card}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-semibold text-white text-xs sm:text-sm truncate flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${riskStyle.dot}`} />
                        <span className="truncate">{preset.name}</span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {isRecommended && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#30D158]/20 text-[#30D158] border border-[#30D158]/35">
                            Ideale
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${riskStyle.badge}`}
                        >
                          {preset.badge}
                        </span>
                      </div>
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
                            className="text-[10px] lg-num px-1.5 py-0.5 rounded bg-black/30 text-zinc-200 border border-white/[0.06]"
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

        {/* Dedicated Highlighted Custom Strategy Configurator */}
        <div className="my-3 rounded-2xl border-2 border-purple-500/35 bg-gradient-to-br from-purple-500/[0.09] via-white/[0.02] to-transparent p-4 sm:p-5 space-y-4 shadow-lg shadow-purple-950/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-purple-400/15">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-xl bg-purple-500/20 border border-purple-400/35 text-purple-200 flex items-center justify-center shrink-0">
                <Compass className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white">
                    Configuratore Strategia Personalizzata
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/30">
                    Su Misura
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Scegli rischio, stile e orizzonte per generare pesi ideali dedicati a{' '}
                  <strong className="text-zinc-200">{activeScopeLabel}</strong>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={applyDynamicStrategy}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold bg-purple-500 hover:bg-purple-400 text-white transition cursor-pointer shrink-0 shadow-md shadow-purple-950/40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Applica Pesi Ideali ({activeScopeLabel})
            </button>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Rischio:</span>
                <div className="lg-segmented">
                  {(
                    [
                      { id: 'prudente', label: 'Prudente', active: '!bg-sky-500/20 !text-sky-300 !border-sky-500/35' },
                      { id: 'bilanciato', label: 'Bilanciato', active: '!bg-amber-500/20 !text-amber-300 !border-amber-500/35' },
                      { id: 'dinamico', label: 'Dinamico', active: '!bg-rose-500/20 !text-rose-300 !border-rose-500/35' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRiskProfile(r.id)}
                      className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                        riskProfile === r.id ? r.active : ''
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Stile:</span>
                <div className="lg-segmented">
                  {(
                    [
                      { id: 'simple', label: 'Semplice' },
                      { id: 'gold', label: '+ Oro' },
                      { id: 'crypto', label: '+ Crypto' },
                      { id: 'defensive', label: 'Difensivo' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStylePreference(st.id)}
                      className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                        stylePreference === st.id
                          ? '!bg-purple-500/25 !text-purple-100 !border-purple-400/40'
                          : ''
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Orizzonte:</span>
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
                  className="lg-input w-14 h-8 px-2 text-xs text-center lg-num"
                />
                <span className="text-[11px] text-zinc-400">anni</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 text-xs text-zinc-300 bg-black/30 border border-white/[0.08] rounded-xl px-3 py-1.5 shrink-0">
              <span>
                Atteso:{' '}
                <strong className="text-[#30D158] lg-num">
                  ~{strategyMetrics.expectedReturnPct.toFixed(1)}%/anno
                </strong>
              </span>
              <span className="text-zinc-600">•</span>
              <span>
                Volatilità: <strong className="text-white">{strategyMetrics.volatilityLabel}</strong>
              </span>
            </div>
          </div>

          {activeStrategyLabel && (
            <div className="rounded-xl border border-[#30D158]/30 bg-[#30D158]/[0.08] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#30D158]">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Strategia attiva: {activeStrategyLabel}</span>
                </div>
                {depositEur > 0 && (
                  <div className="text-[11px] text-zinc-200">
                    {rebalancePlan.some((r) => r.suggestedDepositEur >= 1)
                      ? `Piano del mese (${formatEur(depositEur, 0)}): ${rebalancePlan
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
                title="Nascondi riepilogo strategia"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Smart Deposit Input Bar */}
        <div className="lg-card-nested p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-[#30D158] shrink-0" />
            <div>
              <div className="text-xs font-semibold text-white">Prossimo versamento da ribilanciare (€)</div>
              <div className="text-[11px] text-zinc-400">
                Categoria attiva:{' '}
                <strong className="text-zinc-200">
                  {scope === 'total'
                    ? 'Totale (tutti gli investimenti + liquidità)'
                    : `${activeScopeLabel} (asset${includeLiquidity ? ' + conti' : ''} taggati ${activeScopeLabel})`}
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

        {/* Missing Macro-Classes Notice in Singoli Asset View */}
        {mode === 'asset' && missingMacroClasses.length > 0 && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-white">
                Macro-classi previste dalla strategia non ancora presenti in {activeScopeLabel}:{' '}
              </span>
              {missingMacroClasses.map((m) => `${m.macroClass} (${m.targetPct}%)`).join(' • ')}.
              <span className="text-zinc-300">
                {' '}I pesi qui sotto sono stati ripartiti sui tuoi strumenti esistenti dando priorità agli ETF globali diversificati.
              </span>
            </div>
          </div>
        )}

        {/* Allocation Rows */}
        <div className="space-y-3">
          {rebalancePlan.map((row) => {
            const isUnderweight = row.driftPct < -0.5;
            const isOverweight = row.driftPct > 0.5;
            const matchedPos = mode === 'asset' ? posById.get(row.id) : undefined;
            const estQuotes =
              matchedPos && matchedPos.livePriceEur > 0 && row.suggestedDepositEur >= 1
                ? row.suggestedDepositEur / matchedPos.livePriceEur
                : null;
            return (
              <div key={row.id} className="lg-card-nested p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="font-semibold text-white text-sm truncate">{row.label}</span>
                    {matchedPos && (
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                          isCoreDiversifiedAsset(matchedPos.asset)
                            ? 'bg-[#30D158]/15 text-[#30D158]'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {isCoreDiversifiedAsset(matchedPos.asset) ? 'Core ETF' : 'Satellite'}
                      </span>
                    )}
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
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#30D158] lg-num flex-wrap justify-end">
                        <span className="privacy-blur">+{formatEur(row.suggestedDepositEur, 0)}</span>
                        {estQuotes !== null && (
                          <span className="text-[11px] font-medium text-sky-300">
                            (~{estQuotes >= 1 ? estQuotes.toFixed(1) : estQuotes.toFixed(3)} quote)
                          </span>
                        )}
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

      {/* 2b. Collapsible Analisi & Consigli ETF UCITS (2 Categorie + JustETF) */}
      <div className="lg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              Analisi &amp; Consigli ETF Migliori (JustETF)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {ownedEtfs.length} ETF top già nel tuo portafoglio • {missingEtfs.length} alternative consigliate su JustETF
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="https://www.justetf.com/it/search.html?search=ETFS"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold bg-sky-500/12 border border-sky-500/30 text-sky-300 hover:bg-sky-500/20 transition"
            >
              Esplora JustETF
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setShowJustEtf((v) => !v)}
              className="lg-btn lg-btn-secondary h-8 px-3 text-xs"
            >
              {showJustEtf ? 'Minimizza' : 'Espandi'}
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showJustEtf ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {showJustEtf && (
          <div className="space-y-5 pt-1">
            {/* Categoria 1: Consigliati che hai già in portafoglio */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#30D158]">
                  1. Già nel tuo portafoglio (Migliori scelte confermate — {ownedEtfs.length})
                </span>
              </div>
              {ownedEtfs.length === 0 ? (
                <div className="text-xs text-zinc-400 lg-card-nested p-3">
                  Nessuno degli ETF del catalogo principale è ancora presente nel tuo portafoglio.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {ownedEtfs.map((etf) => (
                    <div
                      key={etf.isin}
                      className="rounded-2xl border border-[#30D158]/30 bg-[#30D158]/[0.05] p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-white text-xs sm:text-sm">
                              {etf.ticker}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                              {etf.macroClass}
                            </span>
                            <span className="text-[10px] lg-num text-zinc-400">TER {etf.ter}</span>
                          </div>
                          <div className="text-xs text-zinc-300 truncate mt-0.5">{etf.name}</div>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#30D158]/20 text-[#30D158] border border-[#30D158]/35 shrink-0">
                          ✓ Già tuo
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">{etf.why}</p>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[11px]">
                        <span className="font-mono text-zinc-500">
                          ISIN: {etf.isin}
                          {etf.ownedPos && (
                            <span className="ml-2 text-[#30D158] font-sans font-semibold privacy-blur">
                              • {formatEur(etf.ownedPos.marketValueEur, 0)}
                            </span>
                          )}
                        </span>
                        <a
                          href={etf.justEtfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium shrink-0"
                        >
                          Scheda JustETF
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Categoria 2: Consigliati per la tua strategia che ancora non hai */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  2. Consigliati per la tua strategia che non hai ancora ({missingEtfs.length})
                </span>
              </div>
              {missingEtfs.length === 0 ? (
                <div className="text-xs text-[#30D158] lg-card-nested p-3">
                  Hai già in portafoglio tutti gli strumenti principali del catalogo!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {missingEtfs.map((etf) => {
                    const isTargeted = etf.classTargetPct > 0;
                    return (
                      <div
                        key={etf.isin}
                        className={`rounded-2xl border p-3.5 space-y-2 ${
                          isTargeted
                            ? 'border-sky-500/30 bg-sky-500/[0.05]'
                            : 'border-white/[0.07] bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-white text-xs sm:text-sm">
                                {etf.ticker}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                                {etf.macroClass}
                              </span>
                              <span className="text-[10px] lg-num text-zinc-400">TER {etf.ter}</span>
                            </div>
                            <div className="text-xs text-zinc-300 truncate mt-0.5">{etf.name}</div>
                          </div>
                          {isTargeted ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/35 shrink-0">
                              Target {etf.classTargetPct}%
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-400 shrink-0">
                              {etf.role}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">{etf.why}</p>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[11px]">
                          <span className="font-mono text-zinc-500">ISIN: {etf.isin}</span>
                          <a
                            href={etf.justEtfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium shrink-0"
                          >
                            Scheda JustETF
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Full-Width AI Portfolio Coach + Google AI Pro/Ultra Credits Setup */}
      <div className="lg-card p-5 flex flex-col justify-between gap-4 min-h-[420px]">
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Bot className="h-4 w-4 text-[#30D158]" />
                AI Portfolio Coach &amp; Ponte Antigravity
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Legge in tempo reale portafoglio, XIRR e obiettivi • Rilevamento automatico del miglior modello Gemini attivo
                {lastUsedModel ? ` (${lastUsedModel})` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="lg-segmented">
                <button
                  type="button"
                  onClick={() => {
                    setGeminiTier('fast');
                    localStorage.setItem('nw-gemini-tier', 'fast');
                  }}
                  className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                    geminiTier === 'fast'
                      ? '!bg-[#30D158]/20 !text-[#30D158] !border-[#30D158]/35'
                      : ''
                  }`}
                >
                  Veloce (Flash)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGeminiTier('pro');
                    localStorage.setItem('nw-gemini-tier', 'pro');
                  }}
                  className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                    geminiTier === 'pro'
                      ? '!bg-purple-500/20 !text-purple-200 !border-purple-400/35'
                      : ''
                  }`}
                >
                  Avanzato (Pro)
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowKeyBox((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  geminiKey
                    ? 'bg-[#30D158]/12 border-[#30D158]/35 text-[#30D158]'
                    : 'bg-sky-500/12 border-sky-500/30 text-sky-300 hover:bg-sky-500/20'
                }`}
                title="Collega i crediti del tuo piano Google AI Pro / Ultra"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {geminiKey ? 'Google AI Collegato' : 'Collega Google AI'}
              </button>
              <button
                type="button"
                onClick={handleCopyBriefing}
                className="lg-btn lg-btn-secondary h-8 px-2.5 text-xs"
                title="Copia snapshot completo per incollarlo nella chat Antigravity"
              >
                <Copy className="h-3.5 w-3.5" />
                Copia per Antigravity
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
              className="rounded-2xl border border-sky-500/25 bg-sky-500/[0.06] p-4 space-y-3 lg-animate-pop"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-semibold text-white">
                  Collega i crediti del tuo piano Google AI Pro / Ultra
                </div>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 underline underline-offset-2"
                >
                  Apri Google AI Studio
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <ol className="text-[11px] text-zinc-300 space-y-1 list-decimal list-inside leading-relaxed">
                <li>
                  Accedi a <strong className="text-white">Google AI Studio</strong> con l&apos;account Google del tuo piano (Pro / Ultra).
                </li>
                <li>
                  Nella barra laterale clicca <strong className="text-white">Claim monthly credits</strong> per riscattare i tuoi crediti mensili ($10–$100/mese) sul progetto.
                </li>
                <li>
                  Crea una <strong className="text-white">Gemini API Key</strong> su quel progetto e incollala qui sotto (rimane salvata sul tuo dispositivo e scala direttamente dai tuoi crediti Google).
                </li>
              </ol>
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  placeholder="AIza..."
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  className="lg-input flex-1 min-w-[200px] h-9 px-3 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingKey || !geminiKey.trim()}
                  className="lg-btn lg-btn-secondary h-9 px-3 text-xs shrink-0 disabled:opacity-50"
                >
                  {testingKey ? 'Verifica...' : 'Testa Connessione'}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center h-9 px-4 rounded-xl text-xs font-semibold bg-[#30D158] hover:bg-[#3be065] text-zinc-950 transition cursor-pointer shrink-0"
                >
                  Salva Chiave
                </button>
              </div>
              {keyTestResult && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs border ${
                    keyTestResult.ok
                      ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                      : 'bg-[#FF453A]/15 border-[#FF453A]/35 text-[#FF453A]'
                  }`}
                >
                  {keyTestResult.text}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Inline Error Diagnostic Alert */}
        {chatError && (
          <div className="rounded-xl border border-[#FF453A]/35 bg-[#FF453A]/10 px-3.5 py-2.5 text-xs text-rose-200 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-[#FF453A] shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Risposta AI non ricevuta</div>
                <div className="text-[11px] opacity-90 mt-0.5">{chatError}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setChatError(null)}
              className="text-rose-300 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Chat Thread */}
        <div
          ref={chatScrollRef}
          className="flex-1 max-h-[360px] overflow-y-auto space-y-3 pr-1 py-1"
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
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-white text-zinc-950 font-medium rounded-br-sm whitespace-pre-wrap'
                      : 'lg-card-nested text-zinc-200 rounded-bl-sm'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <ChatMarkdown content={msg.content} />
                  ) : (
                    msg.content
                  )}
                </div>
              </div>
            ))
          )}
          {sendingChat && (
            <div className="flex justify-start">
              <div className="lg-card-nested rounded-2xl px-3.5 py-2.5 text-xs text-zinc-400 animate-pulse">
                Analisi del portafoglio con {geminiTier === 'pro' ? 'Gemini Pro (auto)' : 'Gemini Flash (auto)'}...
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
      </>
      )}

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
