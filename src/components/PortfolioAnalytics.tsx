import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  Compass,
  ExternalLink,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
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
import {
  adaptPresetToScope,
  ALLOCATION_PRESETS,
  analyzePortfolioDataQuality,
  computeFinancialHealthCheck,
  computeProfileDrivenAllocation,
  DEFAULT_INVESTOR_PROFILE,
  distributeMacroTargetsToAssets,
  estimateStrategyMetrics,
  getMacroClassColor,
  getPersonalizedEtfRecommendations,
  getTopEtfsForMacroClass,
  INVESTOR_ARCHETYPES,
  isCoreDiversifiedAsset,
  MACRO_CATALOG,
  METRICS_GLOSSARY,
  migrateLegacyMacroTargets,
  styleToDiversifiers,
  type StrategyStyle,
} from '../lib/portfolioAdvisor';
import { LiquidSelect } from './LiquidSelect';
import type {
  AllocationScope,
  AllocationSource,
  ConfiguratorMode,
  DiversifierOption,
  InvestorProfile,
  RiskProfile,
  ScopeStrategyState,
  TargetAllocationConfig,
} from '../types/finance';

const DEFAULT_MACRO_TARGETS: Record<string, number> = {
  Azionario: 65,
  'Titoli di Stato & BTP': 15,
  Monetario: 0,
  'Oro & ETC': 15,
  'Immobiliare (REIT)': 0,
  Crypto: 5,
  Liquidità: 0,
};

const DIVERSIFIER_CHIPS: {
  id: DiversifierOption;
  label: string;
  color: string;
  hint: string;
}[] = [
  { id: 'gold', label: '+ Oro & ETC', color: '#f59e0b', hint: 'Protezione inflazione e crisi (10–12%)' },
  { id: 'reit', label: '+ Immobiliare REIT', color: '#fb7185', hint: 'Esposizione immobiliare globale' },
  { id: 'crypto', label: '+ Crypto', color: '#a855f7', hint: 'Satellite ad alta crescita (2–5%)' },
  { id: 'btp_focus', label: 'Focus BTP 12,5%', color: '#60a5fa', hint: 'Sposta parte della quota su Titoli di Stato agevolati' },
];

function getPresetRiskStyle(badge: string) {
  switch (badge) {
    case 'Dinamico':
      return {
        card: 'border-rose-500/30 bg-rose-500/[0.06] hover:border-rose-400/55 hover:bg-rose-500/[0.11]',
        badge: 'bg-rose-500/15 text-rose-300 border border-rose-500/30',
        dot: 'bg-rose-400',
      };
    case 'Bilanciato':
      return {
        card: 'border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400/55 hover:bg-amber-500/[0.11]',
        badge: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
        dot: 'bg-amber-400',
      };
    case 'Difensivo':
      return {
        card: 'border-teal-500/30 bg-teal-500/[0.06] hover:border-teal-400/55 hover:bg-teal-500/[0.11]',
        badge: 'bg-teal-500/15 text-teal-300 border border-teal-500/30',
        dot: 'bg-teal-400',
      };
    default:
      return {
        card: 'border-sky-500/30 bg-sky-500/[0.06] hover:border-sky-400/55 hover:bg-sky-500/[0.11]',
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
  controlledScope,
  onScopeChange,
  onStrategySummaryChange,
}: {
  section?: 'top' | 'performance' | 'all';
  controlledScope?: AllocationScope;
  onScopeChange?: (nextScope: AllocationScope) => void;
  onStrategySummaryChange?: (summary: {
    expectedReturnPct: number;
    horizonYears: number;
    scopeLabel: string;
    activeStrategyLabel: string;
    macroTargets: Record<string, number>;
  }) => void;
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
    totalInvestmentsValue,
    totalLiquidity,
    operationalLiquidityTotal,
  } = useFinance();
  const { toast } = useFeedback();

  useEffect(() => {
    localStorage.removeItem('nw-gemini-key');
    localStorage.removeItem('nw-gemini-tier');
    localStorage.removeItem('nw-gemini-model');
  }, []);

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
    controlledScope ??
    (savedCfg?.scope && savedCfg.scope !== 'investments' ? savedCfg.scope : 'long_term');

  const [internalScope, setInternalScope] = useState<AllocationScope>(initialScope);
  const scope = controlledScope ?? internalScope;

  const initialScopeState = savedCfg?.strategiesByScope?.[scope];

  const [mode, setMode] = useState<'macro' | 'asset'>(savedCfg?.mode ?? 'macro');
  const [configuratorMode, setConfiguratorMode] = useState<ConfiguratorMode>(
    initialScopeState?.configuratorMode ?? savedCfg?.configuratorMode ?? 'simple',
  );
  const [allocationSource, setAllocationSource] = useState<AllocationSource>(
    initialScopeState?.allocationSource ?? savedCfg?.allocationSource ?? 'profile',
  );
  const [riskProfile, setRiskProfile] = useState<RiskProfile>(
    initialScopeState?.riskProfile ?? savedCfg?.riskProfile ?? 'bilanciato',
  );
  const [enabledDiversifiers, setEnabledDiversifiers] = useState<DiversifierOption[]>(() => {
    if (initialScopeState?.enabledDiversifiers) return initialScopeState.enabledDiversifiers;
    if (savedCfg?.enabledDiversifiers) return savedCfg.enabledDiversifiers;
    if (initialScopeState?.stylePreference) {
      return styleToDiversifiers(initialScopeState.stylePreference as StrategyStyle);
    }
    return ['gold'];
  });
  const [horizonInput, setHorizonInput] = useState<string>(
    String(initialScopeState?.horizonYears ?? savedCfg?.horizonYears ?? 10),
  );
  const horizonYears = useMemo(() => {
    const parsed = parseInt(horizonInput, 10);
    if (!Number.isFinite(parsed)) return 1;
    return Math.max(1, Math.min(35, parsed));
  }, [horizonInput]);

  const [activeStrategyLabel, setActiveStrategyLabel] = useState<string>(
    initialScopeState?.activeStrategyLabel ?? savedCfg?.activeStrategyLabel ?? '',
  );

  // UI drawers (clean defaults: presets & JustETF collapsed!)
  const [showPresets, setShowPresets] = useState(false);
  const [presetRiskFilter, setPresetRiskFilter] = useState<string>('Tutti');
  const [showJustEtf, setShowJustEtf] = useState(false);
  const [showOutOfStrategy, setShowOutOfStrategy] = useState(false);
  const [selectedHealthId, setSelectedHealthId] = useState<string | null>(null);
  const [extraVisibleMacros, setExtraVisibleMacros] = useState<string[]>([]);

  // Complete European Investor Profile (deletable string inputs for numbers)
  const initialProfile: InvestorProfile = {
    ...DEFAULT_INVESTOR_PROFILE,
    ...(savedCfg?.investorProfile ?? {}),
  };
  const [ageInput, setAgeInput] = useState<string>(String(initialProfile.age));
  const [emergencyInput, setEmergencyInput] = useState<string>(
    String(initialProfile.emergencyMonthsTarget),
  );
  const [incomeStability, setIncomeStability] = useState<InvestorProfile['incomeStability']>(
    initialProfile.incomeStability,
  );
  const [debtBurden, setDebtBurden] = useState<NonNullable<InvestorProfile['debtBurden']>>(
    initialProfile.debtBurden ?? 'nessuno',
  );
  const [familyStatus, setFamilyStatus] = useState<NonNullable<InvestorProfile['familyStatus']>>(
    initialProfile.familyStatus ?? 'single',
  );
  const [housingStatus, setHousingStatus] = useState<NonNullable<InvestorProfile['housingStatus']>>(
    initialProfile.housingStatus ?? 'renting',
  );
  const [hasPensionFund, setHasPensionFund] = useState<boolean>(
    Boolean(initialProfile.hasPensionFund),
  );
  const [experienceLevel, setExperienceLevel] = useState<
    NonNullable<InvestorProfile['experienceLevel']>
  >(initialProfile.experienceLevel ?? 'intermediate');
  const [maxDrawdownComfort, setMaxDrawdownComfort] = useState<
    InvestorProfile['maxDrawdownComfort']
  >(initialProfile.maxDrawdownComfort);

  const investorProfile: InvestorProfile = useMemo(() => {
    const parsedAge = parseInt(ageInput, 10);
    const parsedEm = parseInt(emergencyInput, 10);
    return {
      age: Number.isFinite(parsedAge) ? Math.max(18, Math.min(85, parsedAge)) : 28,
      emergencyMonthsTarget: Number.isFinite(parsedEm) ? Math.max(1, Math.min(24, parsedEm)) : 6,
      incomeStability,
      debtBurden,
      familyStatus,
      housingStatus,
      hasPensionFund,
      experienceLevel,
      maxDrawdownComfort,
    };
  }, [
    ageInput,
    emergencyInput,
    incomeStability,
    debtBurden,
    familyStatus,
    housingStatus,
    hasPensionFund,
    experienceLevel,
    maxDrawdownComfort,
  ]);

  const [strategiesByScope, setStrategiesByScope] = useState<Record<string, ScopeStrategyState>>(
    () => savedCfg?.strategiesByScope ?? {},
  );

  // Manual / preset overrides when allocationSource !== 'profile'
  const [manualMacroTargets, setManualMacroTargets] = useState<Record<string, number>>(() =>
    initialScopeState?.macroTargets
      ? migrateLegacyMacroTargets(initialScopeState.macroTargets)
      : savedCfg?.macroTargets
      ? migrateLegacyMacroTargets(savedCfg.macroTargets)
      : { ...DEFAULT_MACRO_TARGETS },
  );
  const [manualAssetTargets, setManualAssetTargets] = useState<Record<string, number>>(
    () => initialScopeState?.assetTargets ?? savedCfg?.assetTargets ?? {},
  );
  // Raw input drafts so user can freely delete digits in target % fields
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});

  // Manual Cloud Save Status (no background auto-save — saves only on explicit user confirmation)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<'saved' | 'saving' | 'error'>('saved');

  const markDirty = useCallback(() => {
    setHasUnsavedChanges(true);
    setCloudStatus((prev) => (prev === 'error' ? 'saved' : prev));
  }, []);

  // Glossary modal
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [glossaryFocus, setGlossaryFocus] = useState<string | null>(null);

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

  const includeLiquidity = scope === 'total' || scope === 'house' || scopedLiquidity > 0;

  // Real cashflow metrics (for Health Check & Auto Saving Rate driver)
  const cashflowMetrics = useMemo(() => {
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

    const realSavingRatePct =
      avgMonthlyIncome > 0
        ? Math.max(-50, Math.min(95, ((avgMonthlyIncome - avgMonthlyExpenses) / avgMonthlyIncome) * 100))
        : null;

    const monthlyBurn = Math.max(300, avgMonthlyExpenses);
    const totalLiquidBuffer = Math.max(operationalLiquidityTotal, totalLiquidity);
    const emergencyMonthsCovered = totalLiquidBuffer / monthlyBurn;

    return {
      avgMonthlyExpenses,
      avgMonthlyIncome,
      pacMonthly,
      realSavingRatePct,
      emergencyMonthsCovered,
    };
  }, [selectedYear, expenses, incomes, pacPlans, operationalLiquidityTotal, totalLiquidity]);

  // LIVE Profile-Driven Allocation (recomputes synchronously on EVERY parameter change!)
  const profileRecommendation = useMemo(
    () =>
      computeProfileDrivenAllocation({
        profile: investorProfile,
        scope,
        scopeLabel: activeScopeLabel,
        horizonYears,
        riskProfile,
        configuratorMode,
        enabledDiversifiers,
        includeLiquidity,
        emergencyMonthsCovered: cashflowMetrics.emergencyMonthsCovered,
        realSavingRatePct: cashflowMetrics.realSavingRatePct,
      }),
    [
      investorProfile,
      scope,
      activeScopeLabel,
      horizonYears,
      riskProfile,
      configuratorMode,
      enabledDiversifiers,
      includeLiquidity,
      cashflowMetrics.emergencyMonthsCovered,
      cashflowMetrics.realSavingRatePct,
    ],
  );

  // Effective Macro & Asset targets (LIVE from profile when allocationSource === 'profile', else manual/preset)
  const effectiveMacroTargets = useMemo(
    () =>
      allocationSource === 'profile' ? profileRecommendation.targets : manualMacroTargets,
    [allocationSource, profileRecommendation.targets, manualMacroTargets],
  );

  const propagatedFromMacro = useMemo(
    () =>
      distributeMacroTargetsToAssets(effectiveMacroTargets, scopedPositions, {
        riskProfile,
        preserveMissingClassWeight: true,
      }),
    [effectiveMacroTargets, scopedPositions, riskProfile],
  );

  const effectiveAssetTargets = useMemo(() => {
    if (allocationSource === 'manual' && Object.keys(manualAssetTargets).length > 0) {
      return manualAssetTargets;
    }
    return propagatedFromMacro.assetTargets;
  }, [allocationSource, manualAssetTargets, propagatedFromMacro.assetTargets]);

  const missingMacroClasses = propagatedFromMacro.missingMacroClasses;

  // Handle controlledScope changes (e.g. clicking top Project KPI cards in StrategyPage)
  const prevScopeRef = useRef<AllocationScope>(scope);
  useEffect(() => {
    if (prevScopeRef.current === scope) return;
    const prevScope = prevScopeRef.current;
    prevScopeRef.current = scope;

    // Snapshot previous scope state into strategiesByScope
    const prevSnapshot: ScopeStrategyState = {
      riskProfile,
      horizonYears,
      configuratorMode,
      allocationSource,
      enabledDiversifiers,
      activeStrategyLabel: activeStrategyLabel || undefined,
      macroTargets: effectiveMacroTargets,
      assetTargets: effectiveAssetTargets,
    };

    setStrategiesByScope((prev) => {
      const updated = { ...prev, [prevScope]: prevSnapshot };
      const savedNext = updated[scope];
      if (savedNext) {
        setRiskProfile(savedNext.riskProfile);
        setHorizonInput(String(savedNext.horizonYears));
        if (savedNext.configuratorMode) setConfiguratorMode(savedNext.configuratorMode);
        setAllocationSource(savedNext.allocationSource ?? 'profile');
        if (savedNext.enabledDiversifiers) setEnabledDiversifiers(savedNext.enabledDiversifiers);
        setActiveStrategyLabel(savedNext.activeStrategyLabel ?? '');
        setManualMacroTargets(migrateLegacyMacroTargets(savedNext.macroTargets));
        setManualAssetTargets(savedNext.assetTargets ?? {});
      } else {
        // Default smart values for a newly visited scope
        setAllocationSource('profile');
        setActiveStrategyLabel('');
        if (scope === 'house') {
          setHorizonInput('3');
          setRiskProfile('prudente');
          setEnabledDiversifiers(['btp_focus']);
        } else if (scope === 'long_term') {
          setHorizonInput('12');
          setRiskProfile('dinamico');
        }
      }
      setTargetDrafts({});
      return updated;
    });
  }, [
    scope,
    riskProfile,
    horizonYears,
    configuratorMode,
    allocationSource,
    enabledDiversifiers,
    activeStrategyLabel,
    effectiveMacroTargets,
    effectiveAssetTargets,
  ]);

  // Report strategy expected return up to StrategyPage -> PacSimulator
  const strategyMetrics = useMemo(
    () => estimateStrategyMetrics(effectiveMacroTargets),
    [effectiveMacroTargets],
  );

  useEffect(() => {
    if (!showTop || !onStrategySummaryChange) return;
    onStrategySummaryChange({
      expectedReturnPct: strategyMetrics.expectedReturnPct,
      horizonYears,
      scopeLabel: activeScopeLabel,
      activeStrategyLabel:
        allocationSource === 'profile'
          ? profileRecommendation.strategyName
          : activeStrategyLabel || 'Personalizzata',
      macroTargets: effectiveMacroTargets,
    });
  }, [
    showTop,
    onStrategySummaryChange,
    strategyMetrics.expectedReturnPct,
    horizonYears,
    activeScopeLabel,
    allocationSource,
    profileRecommendation.strategyName,
    activeStrategyLabel,
    effectiveMacroTargets,
  ]);

  // Cloud Auto-Save (debounced 900ms, only runs in showTop instance so no duplicate upserts!)
  const houseGoal = settings?.house_goal_eur ?? 35000;
  const nwGoal = settings?.nw_goal_eur ?? 100000;

  const cloudPayload: TargetAllocationConfig = useMemo(() => {
    const nextStrategiesByScope: Record<string, ScopeStrategyState> = {
      ...strategiesByScope,
      [scope]: {
        riskProfile,
        horizonYears,
        configuratorMode,
        allocationSource,
        enabledDiversifiers,
        activeStrategyLabel:
          allocationSource === 'profile'
            ? profileRecommendation.strategyName
            : activeStrategyLabel || undefined,
        macroTargets: effectiveMacroTargets,
        assetTargets: effectiveAssetTargets,
      },
    };
    return {
      mode,
      scope,
      objective: scope,
      riskProfile,
      horizonYears,
      configuratorMode,
      allocationSource,
      enabledDiversifiers,
      activeStrategyLabel:
        allocationSource === 'profile'
          ? profileRecommendation.strategyName
          : activeStrategyLabel || undefined,
      macroTargets: effectiveMacroTargets,
      assetTargets: effectiveAssetTargets,
      investorProfile,
      strategiesByScope: nextStrategiesByScope,
    };
  }, [
    strategiesByScope,
    scope,
    riskProfile,
    horizonYears,
    configuratorMode,
    allocationSource,
    enabledDiversifiers,
    profileRecommendation.strategyName,
    activeStrategyLabel,
    effectiveMacroTargets,
    effectiveAssetTargets,
    mode,
    investorProfile,
  ]);

  const handleConfirmSave = useCallback(async () => {
    if (!userId || (!hasUnsavedChanges && cloudStatus !== 'error')) return;
    setCloudStatus('saving');
    try {
      const { error } = await supabase.from('user_settings').upsert({
        user_id: userId,
        nw_goal_eur: nwGoal,
        house_goal_eur: houseGoal,
        target_allocation_json: cloudPayload,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setHasUnsavedChanges(false);
      setCloudStatus('saved');
      toast({
        message: 'Strategia e profilo salvati sul Cloud',
        type: 'success',
        durationMs: 2600,
      });
    } catch {
      setCloudStatus('error');
      toast({
        message: 'Errore nel salvataggio Cloud. Riprova.',
        type: 'error',
        durationMs: 3200,
      });
    }
  }, [userId, hasUnsavedChanges, cloudStatus, nwGoal, houseGoal, cloudPayload, toast]);

  // Performance for selectedYear & Full History XIRR (MWR) + TWR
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
        name: 'Tuo Annuo (XIRR)',
        pct: perf.xirr !== null ? Number((perf.xirr * 100).toFixed(2)) : 0,
        color: '#30D158',
      },
      {
        name: `Anno ${selectedYear}`,
        pct: perf.yearModifiedDietz !== null ? Number((perf.yearModifiedDietz * 100).toFixed(2)) : 0,
        color: '#e4e4e7',
      },
      ...(iwdaPos
        ? [
            {
              name: 'Tuo IWDA',
              pct: Number((iwdaPos.unrealizedPnlPct * 100).toFixed(2)),
              color: '#38bdf8',
            },
          ]
        : []),
      {
        name: 'Mercato MSCI',
        pct: Number((benchmarkRate * 100).toFixed(2)),
        color: '#a1a1aa',
      },
      {
        name: 'Caro-vita (Infl.)',
        pct: Number((inflationRate * 100).toFixed(2)),
        color: '#f59e0b',
      },
      {
        name: 'Guadagno Reale',
        pct: realXirr !== null ? Number((realXirr * 100).toFixed(2)) : 0,
        color: realXirr !== null && realXirr >= 0 ? '#4ade80' : '#FF453A',
      },
    ],
    [perf, selectedYear, iwdaPos, benchmarkRate, inflationRate, realXirr],
  );

  // Macro sums & visible classes
  const macroSums = useMemo(() => {
    const sums = new Map<string, number>();
    for (const m of MACRO_CATALOG) sums.set(m.key, 0);
    for (const pos of scopedPositions) {
      const cls = mapAssetToMacroClass(pos.asset.asset_type, pos.asset.name);
      sums.set(cls, (sums.get(cls) ?? 0) + pos.marketValueEur);
    }
    if (includeLiquidity) sums.set('Liquidità', scopedLiquidity);
    return sums;
  }, [scopedPositions, includeLiquidity, scopedLiquidity]);

  // Show ONLY macro-classes that are needed by the active strategy (target > 0),
  // currently held (held > 0), or explicitly added by the user via "+ Aggiungi classe".
  const visibleMacros = useMemo(() => {
    const filtered = MACRO_CATALOG.filter((m) => {
      if (m.key === 'Liquidità' && !includeLiquidity && (effectiveMacroTargets[m.key] ?? 0) <= 0) {
        return false;
      }
      const held = macroSums.get(m.key) ?? 0;
      const target = Number(effectiveMacroTargets[m.key] ?? 0);
      return held > 0 || target > 0 || extraVisibleMacros.includes(m.key);
    });
    return filtered.length > 0 ? filtered : [MACRO_CATALOG[0]];
  }, [includeLiquidity, macroSums, effectiveMacroTargets, extraVisibleMacros]);

  const hiddenMacros = useMemo(
    () =>
      MACRO_CATALOG.filter(
        (m) =>
          !visibleMacros.some((v) => v.key === m.key) &&
          (m.key !== 'Liquidità' || includeLiquidity),
      ),
    [visibleMacros, includeLiquidity],
  );

  const rebalanceInputs: RebalanceInputItem[] = useMemo(() => {
    if (mode === 'macro') {
      return visibleMacros.map((m) => ({
        id: m.key,
        label: m.key,
        color: m.color,
        currentValueEur: macroSums.get(m.key) ?? 0,
        targetPct: Number(effectiveMacroTargets[m.key] ?? 0),
      }));
    }

    const heldAssetRows: RebalanceInputItem[] = scopedPositions.map((pos) => {
      const macroCls = mapAssetToMacroClass(pos.asset.asset_type, pos.asset.name);
      return {
        id: pos.asset.id,
        label: pos.asset.name,
        color: getMacroClassColor(macroCls),
        currentValueEur: pos.marketValueEur,
        targetPct: Number(effectiveAssetTargets[pos.asset.id] ?? 0),
      };
    });

    // Include missing macro-classes as actionable rows in Singoli Asset view when driven by profile/preset
    // so total = 100% and switching Prudente/Bilanciato/Dinamico always updates all percentages honestly!
    const missingRows: RebalanceInputItem[] =
      allocationSource !== 'manual'
        ? missingMacroClasses.map((m) => {
            const cat = MACRO_CATALOG.find((c) => c.key === m.macroClass);
            return {
              id: `missing:${m.macroClass}`,
              label: `${m.macroClass} (da aggiungere)`,
              color: cat?.color ?? '#60a5fa',
              currentValueEur: 0,
              targetPct: m.targetPct,
            };
          })
        : [];

    return [...heldAssetRows, ...missingRows];
  }, [
    mode,
    visibleMacros,
    macroSums,
    scopedPositions,
    effectiveMacroTargets,
    effectiveAssetTargets,
    allocationSource,
    missingMacroClasses,
  ]);

  const targetSum = useMemo(
    () => rebalanceInputs.reduce((acc, i) => acc + (Number.isFinite(i.targetPct) ? i.targetPct : 0), 0),
    [rebalanceInputs],
  );

  const depositEur = parseFloat(depositInput.replace(',', '.')) || 0;
  const rebalancePlan = useMemo(
    () => computeRebalancePlan(rebalanceInputs, depositEur),
    [rebalanceInputs, depositEur],
  );

  // Split into Active-in-Strategy rows (sorted descending by target %) and
  // Out-of-Strategy held rows (owned > 0 € but 0% target, sorted descending by held €)
  // so BOTH Macro-Classi and Singoli Asset stay super clean while preserving exact math!
  const { activePlanRows, outOfStrategyRows, outOfStrategyTotalEur, outOfStrategyTotalPct } =
    useMemo(() => {
      const active: typeof rebalancePlan = [];
      const outOfStrat: typeof rebalancePlan = [];
      for (const row of rebalancePlan) {
        const isManualExtra = mode === 'macro' && extraVisibleMacros.includes(row.id);
        if (row.targetPct > 0 || isManualExtra) {
          active.push(row);
        } else if (row.currentValueEur > 0.01) {
          outOfStrat.push(row);
        }
      }
      active.sort((a, b) => {
        if (b.targetPct !== a.targetPct) return b.targetPct - a.targetPct;
        return b.currentValueEur - a.currentValueEur;
      });
      outOfStrat.sort((a, b) => b.currentValueEur - a.currentValueEur);

      const outEur = outOfStrat.reduce((acc, r) => acc + r.currentValueEur, 0);
      const outPct = outOfStrat.reduce((acc, r) => acc + r.currentPct, 0);
      return {
        activePlanRows: active,
        outOfStrategyRows: outOfStrat,
        outOfStrategyTotalEur: outEur,
        outOfStrategyTotalPct: outPct,
      };
    }, [rebalancePlan, mode, extraVisibleMacros]);

  // Top underweight active classes/assets to suggest where to reallocate out-of-strategy funds
  const topReallocationTargets = useMemo(
    () =>
      activePlanRows
        .filter((r) => r.driftPct < -0.5)
        .sort((a, b) => a.driftPct - b.driftPct)
        .slice(0, 3),
    [activePlanRows],
  );

  // Health Check Pills
  const { pills: healthChecks } = useMemo(
    () =>
      computeFinancialHealthCheck({
        profile: investorProfile,
        avgMonthlyExpenses: cashflowMetrics.avgMonthlyExpenses,
        avgMonthlyIncome: cashflowMetrics.avgMonthlyIncome,
        operationalLiquidity: operationalLiquidityTotal,
        totalLiquidity,
        pacMonthly: cashflowMetrics.pacMonthly,
        activePositions,
        macroTargets: effectiveMacroTargets,
      }),
    [
      investorProfile,
      cashflowMetrics,
      operationalLiquidityTotal,
      totalLiquidity,
      activePositions,
      effectiveMacroTargets,
    ],
  );

  const selectedHealthPill = useMemo(
    () => healthChecks.find((h) => h.id === selectedHealthId) ?? null,
    [healthChecks, selectedHealthId],
  );

  const posById = useMemo(
    () => new Map(scopedPositions.map((p) => [p.asset.id, p])),
    [scopedPositions],
  );

  // Personalized JustETF recommendations (strictly non-owned ETFs)
  const personalizedEtfs = useMemo(
    () =>
      getPersonalizedEtfRecommendations({
        activePositions,
        macroTargets: effectiveMacroTargets,
        horizonYears,
        riskProfile,
        stylePreference: enabledDiversifiers.includes('crypto')
          ? 'crypto'
          : enabledDiversifiers.includes('btp_focus')
          ? 'defensive'
          : enabledDiversifiers.includes('gold')
          ? 'gold'
          : 'simple',
        rebalancePlan,
      }),
    [activePositions, effectiveMacroTargets, horizonYears, riskProfile, enabledDiversifiers, rebalancePlan],
  );

  // Interactive handlers that immediately update allocations & keep selections active!
  const handleSelectRisk = (nextRisk: RiskProfile) => {
    setRiskProfile(nextRisk);
    setAllocationSource('profile');
    setTargetDrafts({});
    setExtraVisibleMacros([]);
    markDirty();
  };

  const handleToggleDiversifier = (id: DiversifierOption) => {
    setEnabledDiversifiers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
    setAllocationSource('profile');
    setTargetDrafts({});
    markDirty();
  };

  const handleApplyArchetype = (archetypeId: string) => {
    const arch = INVESTOR_ARCHETYPES.find((a) => a.id === archetypeId);
    if (!arch) return;
    setRiskProfile(arch.risk);
    setHorizonInput(String(arch.horizonYears));
    setEnabledDiversifiers(arch.diversifiers);
    setAllocationSource('profile');
    setTargetDrafts({});
    markDirty();
    toast({
      message: `Archetipo "${arch.name}" applicato in anteprima — premi Conferma e Salva per salvare`,
      type: 'info',
      durationMs: 2600,
    });
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = ALLOCATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const adaptedMacro = adaptPresetToScope(preset.targets, includeLiquidity);
    const { assetTargets: propagated } = distributeMacroTargetsToAssets(
      adaptedMacro,
      scopedPositions,
      { riskProfile: preset.risk, preserveMissingClassWeight: true },
    );
    setRiskProfile(preset.risk);
    setManualMacroTargets(adaptedMacro);
    setManualAssetTargets(propagated);
    setActiveStrategyLabel(preset.name);
    setAllocationSource('preset');
    setTargetDrafts({});
    setExtraVisibleMacros([]);
    setShowPresets(false);
    markDirty();
    toast({
      message: `Preset "${preset.name}" applicato in anteprima — premi Conferma e Salva per salvare`,
      type: 'info',
      durationMs: 2600,
    });
  };

  const handleTargetInputChange = (id: string, raw: string) => {
    const cleaned = raw.replace(/[^0-9.,]/g, '');
    setTargetDrafts((prev) => ({ ...prev, [id]: cleaned }));
    const parsed = parseFloat(cleaned.replace(',', '.'));
    const num = Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;

    if (mode === 'macro') {
      const nextMacro = { ...effectiveMacroTargets, [id]: num };
      setManualMacroTargets(nextMacro);
      const { assetTargets: propagated } = distributeMacroTargetsToAssets(
        nextMacro,
        scopedPositions,
        { riskProfile, preserveMissingClassWeight: true },
      );
      setManualAssetTargets(propagated);
      setAllocationSource('manual');
      setActiveStrategyLabel('Personalizzata');
    } else {
      const nextAssets = { ...effectiveAssetTargets, [id]: num };
      setManualAssetTargets(nextAssets);
      setManualMacroTargets(effectiveMacroTargets);
      setAllocationSource('manual');
      setActiveStrategyLabel('Personalizzata');
    }
    markDirty();
  };

  const handleTargetInputBlur = (id: string) => {
    setTargetDrafts((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const normalizeTargets = () => {
    if (targetSum <= 0) return;
    setTargetDrafts({});
    if (mode === 'macro') {
      const next: Record<string, number> = { ...effectiveMacroTargets };
      let running = 0;
      visibleMacros.forEach((m, idx) => {
        const raw = Number(effectiveMacroTargets[m.key] ?? 0);
        if (idx === visibleMacros.length - 1) {
          next[m.key] = Math.max(0, Number((100 - running).toFixed(1)));
        } else {
          const scaled = Number(((raw / targetSum) * 100).toFixed(1));
          next[m.key] = scaled;
          running += scaled;
        }
      });
      if (!includeLiquidity) next['Liquidità'] = 0;
      setManualMacroTargets(next);
      const { assetTargets: propagated } = distributeMacroTargetsToAssets(next, scopedPositions);
      setManualAssetTargets(propagated);
      setAllocationSource('manual');
    } else {
      const next: Record<string, number> = {};
      let running = 0;
      scopedPositions.forEach((pos, idx) => {
        const raw = Number(effectiveAssetTargets[pos.asset.id] ?? 0);
        if (idx === scopedPositions.length - 1) {
          next[pos.asset.id] = Math.max(0, Number((100 - running).toFixed(1)));
        } else {
          const scaled = Number(((raw / targetSum) * 100).toFixed(1));
          next[pos.asset.id] = scaled;
          running += scaled;
        }
      });
      setManualAssetTargets(next);
      setAllocationSource('manual');
    }
    markDirty();
  };

  const handleScopeSelectFallback = (nextScope: AllocationScope) => {
    if (onScopeChange) onScopeChange(nextScope);
    else setInternalScope(nextScope);
  };

  const openGlossary = (focusId: string | null = null) => {
    setGlossaryFocus(focusId);
    setGlossaryOpen(true);
  };

  const filteredPresets = useMemo(
    () =>
      presetRiskFilter === 'Tutti'
        ? ALLOCATION_PRESETS
        : ALLOCATION_PRESETS.filter((p) => p.badge === presetRiskFilter),
    [presetRiskFilter],
  );

  return (
    <div className="space-y-5">
      {showTop && (
        <>
          {/* 1. Compact Health Check Pill Strip (Click any pill for advice) */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {healthChecks.map((hc) => {
                const isSelected = selectedHealthId === hc.id;
                const tone =
                  hc.status === 'ok'
                    ? {
                        border: isSelected ? 'border-[#30D158]/60 bg-[#30D158]/[0.12]' : 'border-[#30D158]/25 bg-[#30D158]/[0.05] hover:border-[#30D158]/45',
                        dot: 'bg-[#30D158]',
                        text: 'text-[#30D158]',
                      }
                    : hc.status === 'warning'
                    ? {
                        border: isSelected ? 'border-amber-400/60 bg-amber-500/[0.14]' : 'border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400/50',
                        dot: 'bg-amber-400',
                        text: 'text-amber-300',
                      }
                    : {
                        border: isSelected ? 'border-[#FF453A]/60 bg-[#FF453A]/[0.14]' : 'border-[#FF453A]/30 bg-[#FF453A]/[0.06] hover:border-[#FF453A]/50',
                        dot: 'bg-[#FF453A]',
                        text: 'text-[#FF453A]',
                      };
                return (
                  <button
                    key={hc.id}
                    type="button"
                    onClick={() => setSelectedHealthId((cur) => (cur === hc.id ? null : hc.id))}
                    className={`rounded-2xl border px-3.5 py-2.5 text-left transition cursor-pointer flex items-center justify-between gap-2 ${tone.border}`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-zinc-400 truncate">
                        {hc.label}
                      </div>
                      <div className={`text-xs sm:text-sm font-bold lg-num truncate ${tone.text}`}>
                        {hc.value}
                      </div>
                    </div>
                    <span className={`h-2 w-2 rounded-full shrink-0 ${tone.dot}`} />
                  </button>
                );
              })}
            </div>

            {selectedHealthPill && (
              <div className="rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs text-zinc-200 lg-animate-pop">
                <div className="leading-relaxed">
                  <strong className="text-white">{selectedHealthPill.label}:</strong>{' '}
                  {selectedHealthPill.advice}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHealthId(null)}
                  className="text-zinc-400 hover:text-white transition cursor-pointer shrink-0 mt-0.5"
                  aria-label="Chiudi dettaglio"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* 2. Unified Strategy Studio (2 Columns on Desktop: Left Controls LIVE | Right Allocation & Plan) */}
          <div className="lg-card p-4 sm:p-5 space-y-5">
            {/* Studio Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: activeScopeObj?.color ?? '#30D158' }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-white truncate">
                      Studio Strategia • {activeScopeLabel}
                    </h2>
                    <MetricInfoButton metricId="rebalance" onOpenGlossary={openGlossary} />
                  </div>
                  <p className="text-xs text-zinc-400">
                    Ogni parametro aggiorna in tempo reale i pesi target e il piano del prossimo versamento
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Fallback scope pills if rendered standalone outside StrategyPage */}
                {!controlledScope && (
                  <div className="lg-segmented !p-0.5">
                    {scopeOptions.map((opt) => (
                      <button
                        key={opt.slug}
                        type="button"
                        onClick={() => handleScopeSelectFallback(opt.slug)}
                        className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                          scope === opt.slug ? 'lg-segmented-btn-active' : ''
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Preset Celebri (16) Trigger */}
                <button
                  type="button"
                  onClick={() => setShowPresets((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    showPresets
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/18'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Preset Celebri ({ALLOCATION_PRESETS.length})
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showPresets ? 'rotate-180' : ''}`}
                  />
                </button>

                {/* Manual Cloud Confirmation Save Button / Status */}
                {cloudStatus === 'error' ? (
                  <button
                    type="button"
                    onClick={() => void handleConfirmSave()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold bg-[#FF453A]/15 border border-[#FF453A]/35 text-[#FF453A] hover:bg-[#FF453A]/25 transition cursor-pointer"
                    title="Errore di sincronizzazione cloud: clicca per riprovare"
                  >
                    <CloudOff className="h-3.5 w-3.5" />
                    Riprova Salvataggio
                  </button>
                ) : cloudStatus === 'saving' ? (
                  <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium border bg-white/[0.05] border-white/15 text-zinc-300 select-none">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Salvataggio...
                  </span>
                ) : hasUnsavedChanges ? (
                  <button
                    type="button"
                    onClick={() => void handleConfirmSave()}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl text-xs font-semibold bg-[#30D158] hover:bg-[#28bd4d] text-black shadow-sm transition cursor-pointer"
                    title="Conferma e salva sul Cloud tutte le modifiche fatte alla strategia e al profilo"
                  >
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    Conferma e Salva
                  </button>
                ) : (
                  <span
                    title="Nessuna modifica in sospeso: la strategia è sincronizzata sul tuo account Cloud."
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-medium border select-none bg-[#30D158]/10 border-[#30D158]/25 text-[#30D158]"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    Salvato Cloud
                  </span>
                )}
              </div>
            </div>

            {/* Collapsible Famous Presets Drawer (16 Portfolios, Risk-Colored + Filterable) */}
            {showPresets && (
              <div className="lg-card-nested p-4 space-y-3 lg-animate-pop">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mr-1">
                      Filtra:
                    </span>
                    {['Tutti', 'Dinamico', 'Bilanciato', 'Difensivo', 'Prudente'].map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setPresetRiskFilter(f)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                          presetRiskFilter === f
                            ? 'bg-white/15 border-white/30 text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPresets(false)}
                    className="text-zinc-400 hover:text-white transition cursor-pointer p-1"
                    aria-label="Chiudi preset"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {filteredPresets.map((preset) => {
                    const previewTargets = adaptPresetToScope(preset.targets, includeLiquidity);
                    const riskStyle = getPresetRiskStyle(preset.badge);
                    const isActivePreset =
                      allocationSource === 'preset' && activeStrategyLabel === preset.name;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyPreset(preset.id)}
                        className={`rounded-xl border p-3 text-left transition cursor-pointer space-y-1.5 ${
                          riskStyle.card
                        } ${isActivePreset ? 'ring-1 ring-white/50' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-white text-xs truncate flex items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full shrink-0 ${riskStyle.dot}`} />
                            <span className="truncate">{preset.name}</span>
                          </span>
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${riskStyle.badge}`}
                          >
                            {preset.badge}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {preset.author} • {preset.horizon}
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {Object.entries(previewTargets)
                            .filter(([, pct]) => pct > 0)
                            .map(([k, pct]) => (
                              <span
                                key={k}
                                className="text-[10px] lg-num px-1.5 py-0.5 rounded bg-black/35 text-zinc-200 border border-white/[0.06]"
                              >
                                {k.replace('Titoli di Stato & ', '').replace('Immobiliare (REIT)', 'REIT')}{' '}
                                {pct}%
                              </span>
                            ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main 2-Column Studio Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT COLUMN (5 cols): Dual-Mode Personalization Controls (LIVE!) */}
              <div className="lg:col-span-5 lg-card-nested p-4 space-y-4">
                {/* Semplice vs Avanzata Mode Switch */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-purple-300" />
                    Personalizzazione
                  </div>
                  <div className="lg-segmented !p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfiguratorMode('simple');
                        setAllocationSource('profile');
                        markDirty();
                      }}
                      className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                        configuratorMode === 'simple'
                          ? '!bg-white/15 !text-white !border-white/25'
                          : ''
                      }`}
                    >
                      Semplice
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfiguratorMode('advanced');
                        setAllocationSource('profile');
                        markDirty();
                      }}
                      className={`lg-segmented-btn !py-1 !px-2.5 !text-[11px] ${
                        configuratorMode === 'advanced'
                          ? '!bg-purple-500/25 !text-purple-100 !border-purple-400/40'
                          : ''
                      }`}
                    >
                      Avanzata (EU)
                    </button>
                  </div>
                </div>

                {/* Risk Profile Selector (Always active, live & persistent!) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400 font-medium">Profilo di Rischio</span>
                    <span className="text-zinc-500">Aggiorna subito i pesi</span>
                  </div>
                  <div className="lg-segmented w-full grid grid-cols-3">
                    {(
                      [
                        {
                          id: 'prudente',
                          label: 'Prudente',
                          active: '!bg-sky-500/20 !text-sky-300 !border-sky-500/40',
                        },
                        {
                          id: 'bilanciato',
                          label: 'Bilanciato',
                          active: '!bg-amber-500/20 !text-amber-300 !border-amber-500/40',
                        },
                        {
                          id: 'dinamico',
                          label: 'Dinamico',
                          active: '!bg-rose-500/20 !text-rose-300 !border-rose-500/40',
                        },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleSelectRisk(r.id)}
                        className={`lg-segmented-btn !py-1.5 !text-xs justify-center ${
                          riskProfile === r.id ? r.active : ''
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Horizon Slider + Deletable Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-zinc-400 font-medium">Orizzonte ({activeScopeLabel})</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={horizonInput}
                        onChange={(e) => {
                          setHorizonInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2));
                          setAllocationSource('profile');
                          markDirty();
                        }}
                        onBlur={() => {
                          const p = parseInt(horizonInput, 10);
                          setHorizonInput(String(Number.isFinite(p) ? Math.max(1, Math.min(35, p)) : 1));
                        }}
                        className="lg-input w-12 h-7 px-1.5 text-xs text-center lg-num"
                      />
                      <span className="text-zinc-400">anni</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    value={Math.min(30, horizonYears)}
                    onChange={(e) => {
                      setHorizonInput(e.target.value);
                      setAllocationSource('profile');
                      markDirty();
                    }}
                    className="w-full accent-zinc-200 cursor-pointer"
                  />
                </div>

                {/* Composable Asset Class Chips */}
                <div className="space-y-1.5">
                  <div className="text-[11px] text-zinc-400 font-medium">
                    Classi Extra (combinabili)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DIVERSIFIER_CHIPS.map((chip) => {
                      const active = enabledDiversifiers.includes(chip.id);
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          title={chip.hint}
                          onClick={() => handleToggleDiversifier(chip.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium border transition cursor-pointer ${
                            active
                              ? 'text-white'
                              : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                          }`}
                          style={
                            active
                              ? {
                                  backgroundColor: `${chip.color}22`,
                                  borderColor: `${chip.color}66`,
                                }
                              : undefined
                          }
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: chip.color }}
                          />
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* MODE-SPECIFIC SECTION: Simple Archetypes vs Full European Profile */}
                {configuratorMode === 'simple' ? (
                  <div className="space-y-3 pt-2 border-t border-white/[0.07]">
                    <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                      <Compass className="h-3.5 w-3.5 text-zinc-400" />
                      Archetipi Rapidi (1 click)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {INVESTOR_ARCHETYPES.map((arch) => (
                        <button
                          key={arch.id}
                          type="button"
                          onClick={() => handleApplyArchetype(arch.id)}
                          className="rounded-xl border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/20 p-2.5 text-left transition cursor-pointer space-y-0.5"
                        >
                          <div className="text-xs font-semibold text-white truncate">{arch.name}</div>
                          <div className="text-[10px] text-zinc-400 leading-snug">
                            {arch.subtitle}
                          </div>
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setConfiguratorMode('advanced');
                        setAllocationSource('profile');
                        markDirty();
                      }}
                      className="w-full rounded-xl border border-purple-500/30 bg-purple-500/[0.08] hover:bg-purple-500/[0.14] px-3 py-2.5 text-left transition cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-semibold text-purple-200">
                          Vuoi la calibrazione personale completa?
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Età, stabilità reddito (P.IVA/fisso), debiti, famiglia, casa e statistiche BCE
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-purple-300 shrink-0" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-white/[0.07] lg-animate-pop">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-200 uppercase tracking-wider">
                        Profilo Europeo (BCE / ESMA)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">Età (anni)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={ageInput}
                          onChange={(e) => {
                            setAgeInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2));
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          onBlur={() => {
                            const n = parseInt(ageInput, 10);
                            setAgeInput(String(Number.isFinite(n) ? Math.max(18, Math.min(85, n)) : 28));
                          }}
                          placeholder="28"
                          className="lg-input w-full h-8 px-2.5 text-xs lg-num"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Mesi Emergenza{' '}
                          <span className="text-zinc-500">
                            (BCE: {profileRecommendation.recommendedEmergencyMonths}m)
                          </span>
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={emergencyInput}
                          onChange={(e) => {
                            setEmergencyInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2));
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          onBlur={() => {
                            const n = parseInt(emergencyInput, 10);
                            setEmergencyInput(
                              String(Number.isFinite(n) ? Math.max(1, Math.min(24, n)) : 6),
                            );
                          }}
                          placeholder="6"
                          className="lg-input w-full h-8 px-2.5 text-xs lg-num"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Stabilità Reddito
                        </label>
                        <LiquidSelect
                          value={incomeStability}
                          onChange={(v) => {
                            setIncomeStability(v as InvestorProfile['incomeStability']);
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: 'fisso', label: 'Dipendente / Fisso' },
                            { value: 'misto', label: 'Misto / Bonus' },
                            { value: 'variabile', label: 'P.IVA / Variabile' },
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Impegni / Debiti (DSTI)
                        </label>
                        <LiquidSelect
                          value={debtBurden}
                          onChange={(v) => {
                            setDebtBurden(v as NonNullable<InvestorProfile['debtBurden']>);
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: 'nessuno', label: 'Nessun debito' },
                            { value: 'gestibile', label: 'Rate gestibili (<25%)' },
                            { value: 'alto', label: 'Impegni elevati (>30%)' },
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Situazione Familiare
                        </label>
                        <LiquidSelect
                          value={familyStatus}
                          onChange={(v) => {
                            setFamilyStatus(v as NonNullable<InvestorProfile['familyStatus']>);
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: 'single', label: 'Single / Autonomo' },
                            { value: 'couple_dual', label: 'Coppia (2 redditi)' },
                            { value: 'family_dependents', label: 'Famiglia / Figli' },
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Situazione Abitativa
                        </label>
                        <LiquidSelect
                          value={housingStatus}
                          onChange={(v) => {
                            setHousingStatus(v as NonNullable<InvestorProfile['housingStatus']>);
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: 'renting', label: 'Affitto / Casa futura' },
                            { value: 'owner_mortgage', label: 'Proprietà con mutuo' },
                            { value: 'owner_free', label: 'Proprietà senza mutuo' },
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Fondo Pensione / TFR
                        </label>
                        <LiquidSelect
                          value={hasPensionFund ? 'yes' : 'no'}
                          onChange={(v) => {
                            setHasPensionFund(v === 'yes');
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: 'no', label: 'Non attivo' },
                            { value: 'yes', label: 'Attivo (TFR / F.P.)' },
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Esperienza (ESMA)
                        </label>
                        <LiquidSelect
                          value={experienceLevel}
                          onChange={(v) => {
                            setExperienceLevel(
                              v as NonNullable<InvestorProfile['experienceLevel']>,
                            );
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: 'beginner', label: 'Principiante' },
                            { value: 'intermediate', label: 'Intermedio' },
                            { value: 'expert', label: 'Esperto' },
                          ]}
                        />
                      </div>

                      <div className="col-span-2">
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Calo Massimo Sopportabile (Tolleranza Psicologica)
                        </label>
                        <LiquidSelect
                          value={String(maxDrawdownComfort)}
                          onChange={(v) => {
                            setMaxDrawdownComfort(
                              Number(v) as InvestorProfile['maxDrawdownComfort'],
                            );
                            setAllocationSource('profile');
                            markDirty();
                          }}
                          size="xs"
                          options={[
                            { value: '10', label: 'Prudente (max -10%)' },
                            { value: '20', label: 'Equilibrato (max -20%)' },
                            { value: '35', label: 'Aggressivo (max -35%)' },
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Transparent Live Factor Breakdown */}
                <div className="rounded-xl bg-black/30 border border-white/[0.07] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    <span>Calcolo quota Azionaria</span>
                    <span className="text-[#30D158] lg-num">
                      Azionario: {profileRecommendation.effectiveEquityCap}%
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {profileRecommendation.factorBreakdown.map((f, idx) => (
                      <span
                        key={f.id}
                        title={f.detail}
                        className={`text-[10px] lg-num px-1.5 py-0.5 rounded-md border ${
                          idx === 0
                            ? 'bg-white/10 border-white/20 text-white font-semibold'
                            : f.deltaEquity > 0
                            ? 'bg-[#30D158]/10 border-[#30D158]/25 text-[#30D158]'
                            : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                        }`}
                      >
                        {f.label}{' '}
                        {idx === 0
                          ? `${f.deltaEquity}%`
                          : `${f.deltaEquity > 0 ? '+' : ''}${f.deltaEquity}%`}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN (7 cols): Live Allocation Bars & Monthly Rebalance Plan */}
              <div className="lg:col-span-7 space-y-3.5">
                {/* Right Column Toolbar: View Mode + Source Indicator + Metrics */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="lg-segmented !p-0.5">
                      <button
                        type="button"
                        onClick={() => setMode('macro')}
                        className={`lg-segmented-btn !py-1.5 !px-3 !text-xs ${
                          mode === 'macro'
                            ? '!bg-white/15 !text-white !border-white/25'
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
                            ? '!bg-white/15 !text-white !border-white/25'
                            : ''
                        }`}
                      >
                        Singoli Asset
                      </button>
                    </div>

                    {allocationSource !== 'profile' && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-medium px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
                          {allocationSource === 'preset'
                            ? `Preset: ${activeStrategyLabel}`
                            : 'Pesi manuali'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAllocationSource('profile');
                            setTargetDrafts({});
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 transition cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Riallinea
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-zinc-300 lg-num">
                    <span>
                      Atteso{' '}
                      <strong className="text-[#30D158]">
                        ~{strategyMetrics.expectedReturnPct.toFixed(1)}%/a
                      </strong>
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span>
                      Vol. <strong className="text-white">{strategyMetrics.volatilityLabel}</strong>
                    </span>
                  </div>
                </div>

                {/* Compact Deposit & Sum Strip */}
                <div className="lg-card-nested px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <Sparkles className="h-3.5 w-3.5 text-[#30D158] shrink-0" />
                    <span className="font-medium text-zinc-200">Prossimo versamento (€)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={depositInput}
                      onChange={(e) => setDepositInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                      className="lg-input w-24 h-8 px-2.5 text-xs font-semibold text-right lg-num"
                      placeholder="500"
                    />
                    <span
                      className={`text-[11px] lg-num px-2 py-1 rounded-lg border ${
                        Math.abs(targetSum - 100) < 0.2
                          ? 'bg-[#30D158]/10 border-[#30D158]/30 text-[#30D158]'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      }`}
                    >
                      Somma {targetSum.toFixed(0)}%
                    </span>
                    {Math.abs(targetSum - 100) >= 0.2 && (
                      <button
                        type="button"
                        onClick={normalizeTargets}
                        className="lg-btn lg-btn-secondary h-8 px-2.5 text-[11px]"
                      >
                        Normalizza 100%
                      </button>
                    )}
                  </div>
                </div>

                {/* Missing Macro-Classes Notice in Singoli Asset View */}
                {mode === 'asset' && missingMacroClasses.length > 0 && (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">Classi non ancora detenute: </span>
                      {missingMacroClasses.map((m) => `${m.macroClass} (${m.targetPct}%)`).join(' • ')}.
                      <button
                        type="button"
                        onClick={() => setShowJustEtf(true)}
                        className="ml-1.5 underline text-sky-300 hover:text-sky-200 cursor-pointer"
                      >
                        Vedi ETF consigliati ↓
                      </button>
                    </div>
                  </div>
                )}

                {/* Allocation Rows (Active in Strategy, sorted descending by Target %) */}
                <div className="space-y-2.5">
                  {activePlanRows.map((row) => {
                    const isUnderweight = row.driftPct < -0.5;
                    const isOverweight = row.driftPct > 0.5;
                    const isMissingVirtual = row.id.startsWith('missing:');
                    const macroClassForRow =
                      mode === 'macro'
                        ? row.id
                        : isMissingVirtual
                        ? row.id.replace('missing:', '')
                        : null;
                    const isMissingCategory =
                      isMissingVirtual ||
                      (mode === 'macro' &&
                        row.id !== 'Liquidità' &&
                        row.currentValueEur <= 0.01 &&
                        row.targetPct > 0);
                    const categoryEtfs =
                      macroClassForRow && macroClassForRow !== 'Liquidità'
                        ? getTopEtfsForMacroClass(macroClassForRow, 3)
                        : [];
                    const matchedPos =
                      mode === 'asset' && !isMissingVirtual ? posById.get(row.id) : undefined;
                    const estQuotes =
                      matchedPos && matchedPos.livePriceEur > 0 && row.suggestedDepositEur >= 1
                        ? row.suggestedDepositEur / matchedPos.livePriceEur
                        : null;
                    const inputVal =
                      targetDrafts[row.id] !== undefined
                        ? targetDrafts[row.id]
                        : String(row.targetPct);
                    return (
                      <div
                        key={row.id}
                        className={`lg-card-nested p-3 space-y-2 ${
                          isMissingCategory ? '!border-dashed !border-sky-500/35 bg-sky-500/[0.03]' : ''
                        }`}
                      >
                        {/* Row 1: Asset / Macro Name + Badge + Euro Value */}
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="font-semibold text-white text-xs sm:text-sm truncate">
                              {mode === 'macro' && isMissingCategory
                                ? `${row.label} (da aggiungere)`
                                : row.label}
                            </span>
                            {matchedPos && (
                              <span
                                className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${
                                  isCoreDiversifiedAsset(matchedPos.asset)
                                    ? 'bg-[#30D158]/15 text-[#30D158]'
                                    : 'bg-amber-500/15 text-amber-300'
                                }`}
                              >
                                {isCoreDiversifiedAsset(matchedPos.asset) ? 'Core ETF' : 'Satellite'}
                              </span>
                            )}
                            {isMissingCategory && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/25 shrink-0">
                                Nuovo
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-zinc-400 lg-num privacy-blur shrink-0">
                            {formatEur(row.currentValueEur, 0)}
                          </span>
                        </div>

                        {/* Row 2: Clean, Never-Colliding Current % vs Target % Input */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="text-[11px] lg-num">
                            <span className="text-zinc-500">Attuale: </span>
                            <span className="text-zinc-200 font-semibold">
                              {row.currentPct.toFixed(1)}%
                            </span>
                            <span
                              className={`ml-1.5 ${
                                isUnderweight
                                  ? 'text-amber-300'
                                  : isOverweight
                                  ? 'text-zinc-500'
                                  : 'text-[#30D158]'
                              }`}
                            >
                              ({row.driftPct >= 0 ? '+' : ''}
                              {row.driftPct.toFixed(1)}%)
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-zinc-500">Target</span>
                            {isMissingVirtual ? (
                              <span className="inline-flex items-center justify-center min-w-[3.5rem] h-7 px-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs font-semibold text-sky-300 lg-num">
                                {row.targetPct}%
                              </span>
                            ) : (
                              <>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={inputVal}
                                  onChange={(e) => handleTargetInputChange(row.id, e.target.value)}
                                  onBlur={() => handleTargetInputBlur(row.id)}
                                  className={`lg-input w-16 h-7 px-2 text-xs text-right font-semibold lg-num ${
                                    isMissingCategory ? '!text-sky-300' : ''
                                  }`}
                                />
                                <span className="text-[11px] text-zinc-400">%</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="relative h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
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
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-zinc-500">Versamento consigliato</span>
                            {row.suggestedDepositEur >= 1 ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#30D158] lg-num flex-wrap justify-end">
                                <span className="privacy-blur">
                                  +{formatEur(row.suggestedDepositEur, 0)}
                                </span>
                                {estQuotes !== null && (
                                  <span className="text-[10px] font-medium text-sky-300">
                                    (~{estQuotes >= 1 ? estQuotes.toFixed(1) : estQuotes.toFixed(3)}{' '}
                                    quote)
                                  </span>
                                )}
                                <ArrowRight className="h-3 w-3 text-zinc-600" />
                                <span className="text-zinc-400 font-normal">
                                  {row.projectedPct.toFixed(1)}%
                                </span>
                              </span>
                            ) : (
                              <span className="text-zinc-600">0 € (già a target)</span>
                            )}
                          </div>
                        )}

                        {/* Direct Best JustETF Links for each Category */}
                        {categoryEtfs.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-white/[0.06]">
                            <span className="text-[10px] font-medium text-zinc-500">
                              Migliori JustETF:
                            </span>
                            {categoryEtfs.map((etf) => (
                              <a
                                key={etf.isin}
                                href={etf.justEtfUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={`${etf.name} (${etf.isin}) • TER ${etf.ter} — ${etf.why}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.04] hover:bg-sky-500/15 border border-white/[0.08] hover:border-sky-400/35 text-[10px] font-medium text-zinc-200 hover:text-sky-200 transition"
                              >
                                <span>{etf.ticker}</span>
                                <span className="text-zinc-500 lg-num">{etf.ter}</span>
                                <ExternalLink className="h-2.5 w-2.5 text-sky-400 shrink-0" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Out-of-Strategy Held Assets / Categories Toggle (Both Macro-Classi & Singoli Asset) */}
                {outOfStrategyRows.length > 0 && (
                  <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowOutOfStrategy((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-amber-500/[0.06] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        <span className="text-xs font-semibold text-amber-200">
                          Fuori Strategia ({outOfStrategyRows.length}{' '}
                          {mode === 'macro'
                            ? outOfStrategyRows.length === 1
                              ? 'categoria'
                              : 'categorie'
                            : outOfStrategyRows.length === 1
                            ? 'asset'
                            : 'asset'}
                          )
                        </span>
                        <span className="text-[11px] text-amber-300/80 lg-num privacy-blur">
                          {formatEur(outOfStrategyTotalEur, 0)} ({outOfStrategyTotalPct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200 shrink-0">
                        <span className="hidden sm:inline">
                          {showOutOfStrategy ? 'Nascondi' : 'Come riallocare'}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            showOutOfStrategy ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {showOutOfStrategy && (
                      <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-amber-500/15 lg-animate-pop">
                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          Possiedi questi strumenti ma la strategia attiva assegna loro{' '}
                          <strong className="text-white">0%</strong>. Puoi lasciarli diluire con i
                          prossimi PAC (senza pagare tasse) oppure riallocare{' '}
                          <strong className="text-amber-200 lg-num privacy-blur">
                            {formatEur(outOfStrategyTotalEur, 0)}
                          </strong>
                          {topReallocationTargets.length > 0 ? (
                            <>
                              {' '}verso le aree sottopeso:{' '}
                              <strong className="text-[#30D158]">
                                {topReallocationTargets
                                  .map((t) => `${t.label} (target ${t.targetPct}%)`)
                                  .join(', ')}
                              </strong>
                              .
                            </>
                          ) : (
                            '.'
                          )}
                        </p>

                        <div className="space-y-1.5">
                          {outOfStrategyRows.map((row) => (
                            <div
                              key={`oos-${row.id}`}
                              className="rounded-xl bg-black/30 border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: row.color }}
                                />
                                <span className="text-xs font-medium text-zinc-200 truncate">
                                  {row.label}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 shrink-0">
                                  Target 0%
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 text-[11px] lg-num">
                                <span className="text-zinc-300 font-semibold privacy-blur">
                                  {formatEur(row.currentValueEur, 0)}
                                </span>
                                <span className="text-zinc-500">({row.currentPct.toFixed(1)}%)</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (mode === 'macro') {
                                      setExtraVisibleMacros((prev) =>
                                        prev.includes(row.id) ? prev : [...prev, row.id],
                                      );
                                    } else {
                                      handleTargetInputChange(row.id, '5');
                                    }
                                  }}
                                  className="text-[10px] font-medium px-2 py-0.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/10 transition cursor-pointer"
                                  title="Includi manualmente nella strategia"
                                >
                                  Includi
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Add Hidden Macro-Classes */}
                {mode === 'macro' && hiddenMacros.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] text-zinc-500">Aggiungi classe:</span>
                    {hiddenMacros.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setExtraVisibleMacros((prev) => [...prev, m.key])}
                        className="lg-chip-btn !text-[11px] !py-0.5"
                      >
                        <Plus className="h-3 w-3" />
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} />
                        {m.key}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* General Confirmation Bar (appears ONLY when user has unsaved edits) */}
            {hasUnsavedChanges && (
              <div className="rounded-2xl border border-[#30D158]/35 bg-[#30D158]/[0.07] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 lg-animate-pop">
                <div className="flex items-center gap-2.5 text-xs text-zinc-200">
                  <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                  <span>
                    Hai modifiche in anteprima alla strategia. Conferma per salvare tutto sul Cloud.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={cloudStatus === 'saving'}
                  onClick={() => void handleConfirmSave()}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold bg-[#30D158] hover:bg-[#28bd4d] disabled:opacity-60 text-black shadow-sm transition cursor-pointer shrink-0"
                >
                  {cloudStatus === 'saving' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Salvataggio...
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      Conferma e Salva Tutto
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Collapsible JustETF Drawer (Closed by default to keep page super clean!) */}
            <div className="pt-3 border-t border-white/[0.07]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowJustEtf((v) => !v)}
                  className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-zinc-200 hover:text-white transition cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>ETF Consigliati su Misura (JustETF)</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300">
                    {personalizedEtfs.length > 0
                      ? `${personalizedEtfs.length} nuovi suggeriti`
                      : 'Copertura completa'}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-zinc-400 transition-transform ${
                      showJustEtf ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showJustEtf && (
                  <a
                    href="https://www.justetf.com/it/search.html?search=ETFS"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 transition"
                  >
                    Esplora JustETF
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {showJustEtf && (
                <div className="mt-3 lg-animate-pop">
                  {personalizedEtfs.length === 0 ? (
                    <div className="rounded-xl border border-[#30D158]/25 bg-[#30D158]/[0.05] p-3.5 text-xs text-[#30D158]">
                      Il tuo portafoglio copre già tutte le macro-classi della strategia attiva con strumenti ottimali!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {personalizedEtfs.map((etf) => (
                        <div
                          key={etf.isin}
                          className={`rounded-2xl border p-3 space-y-1.5 transition ${
                            etf.targetPct > 0
                              ? 'border-sky-500/30 bg-sky-500/[0.05]'
                              : 'border-white/[0.08] bg-white/[0.02]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-white text-xs">
                                  {etf.ticker}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                                  {etf.macroClass}
                                </span>
                                <span className="text-[10px] lg-num text-zinc-400">TER {etf.ter}</span>
                              </div>
                              <div className="text-[11px] text-zinc-300 truncate mt-0.5">
                                {etf.name}
                              </div>
                            </div>
                            {etf.targetPct > 0 && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/35 shrink-0">
                                {etf.targetPct}%
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {etf.whyForYou}
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[10px]">
                            <span className="font-mono text-zinc-500">{etf.isin}</span>
                            <a
                              href={etf.justEtfUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium shrink-0"
                            >
                              JustETF
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Performance Storica (XIRR / TWR) + Benchmark — Bottom of Page */}
      {showPerformance && (
        <div className="lg-card p-5 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#30D158]" />
                Come stanno andando i tuoi investimenti ({selectedYear})
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Rendimento reale dei tuoi soldi rispetto al caro-vita e alla borsa mondiale
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openGlossary(null)}
                className="lg-btn lg-btn-secondary h-8 px-3 text-xs"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Spiegazione Semplice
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
                <span>Borsa %</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={benchmarkInput}
                  onChange={(e) => setBenchmarkInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="lg-input w-14 h-8 px-2 text-xs text-center lg-num"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <span>Infl. %</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={inflationInput}
                  onChange={(e) => setInflationInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="lg-input w-14 h-8 px-2 text-xs text-center lg-num"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="lg-card-nested p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
                <span>Ritmo Annuo Reale (XIRR)</span>
                <MetricInfoButton metricId="xirr" onOpenGlossary={openGlossary} />
              </div>
              <div
                className={`text-xl font-bold lg-num ${
                  perf.xirr === null
                    ? 'text-zinc-500'
                    : perf.xirr >= 0
                    ? 'text-[#30D158]'
                    : 'text-[#FF453A]'
                }`}
              >
                {perf.xirr !== null ? formatPct(perf.xirr) : 'N/D'}
              </div>
              <div className="text-[11px] text-zinc-400 leading-snug">
                Quanto rendono i tuoi soldi all&apos;anno contando le date reali di ogni versamento.
              </div>
              <div className="text-[10px] text-zinc-500">
                {perf.firstTxDate
                  ? `Dal ${perf.firstTxDate} (${perf.daysInvested} gg)`
                  : 'Nessun movimento'}
              </div>
            </div>

            <div className="lg-card-nested p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
                <span>Andamento {selectedYear} (TWR)</span>
                <MetricInfoButton metricId="twr" onOpenGlossary={openGlossary} />
              </div>
              <div
                className={`text-xl font-bold lg-num ${
                  perf.yearModifiedDietz === null
                    ? 'text-zinc-500'
                    : perf.yearModifiedDietz >= 0
                    ? 'text-white'
                    : 'text-[#FF453A]'
                }`}
              >
                {perf.yearModifiedDietz !== null ? formatPct(perf.yearModifiedDietz) : 'N/D'}
              </div>
              <div className="text-[11px] text-zinc-400 leading-snug">
                Come sono andati i mercati del tuo portafoglio quest&apos;anno, a prescindere da quando hai versato.
              </div>
              <div className="text-[10px] text-zinc-500 lg-num privacy-blur">
                Versato nel {selectedYear}: {formatEur(perf.yearInvestedEur, 0)}
              </div>
            </div>

            <div className="lg-card-nested p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
                <span>Guadagno Reale (Netto Inflazione)</span>
                <MetricInfoButton metricId="realReturn" onOpenGlossary={openGlossary} />
              </div>
              <div
                className={`text-xl font-bold lg-num ${
                  realXirr === null
                    ? 'text-zinc-500'
                    : realXirr >= 0
                    ? 'text-[#30D158]'
                    : 'text-[#FF453A]'
                }`}
              >
                {realXirr !== null ? formatPct(realXirr) : 'N/D'}
              </div>
              <div className="text-[11px] text-zinc-400 leading-snug">
                Il tuo guadagno vero dopo aver tolto il caro-vita ({inflationInput}%/anno).
              </div>
              <div className="text-[10px] text-zinc-500">
                Sopra lo 0% = potere d&apos;acquisto in crescita
              </div>
            </div>

            <div className="lg-card-nested p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
                <span>Confronto vs Borsa Mondiale</span>
                <MetricInfoButton metricId="benchmark" onOpenGlossary={openGlossary} />
              </div>
              <div
                className={`text-xl font-bold lg-num ${
                  alphaVsBenchmark === null
                    ? 'text-zinc-500'
                    : alphaVsBenchmark >= 0
                    ? 'text-[#30D158]'
                    : 'text-[#FF453A]'
                }`}
              >
                {alphaVsBenchmark !== null ? formatPct(alphaVsBenchmark) : 'N/D'}
              </div>
              <div className="text-[11px] text-zinc-400 leading-snug">
                Differenza rispetto a investire solo in azioni mondiali (senza XEON/Oro).
              </div>
              <div className="text-[10px] text-zinc-500">
                {iwdaPos
                  ? `Tuo IWDA da acquisto: ${formatPct(iwdaPos.unrealizedPnlPct)}`
                  : `Media borsa: ${benchmarkInput}%/anno`}
              </div>
            </div>
          </div>

          <div className="lg-card-nested p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-[#30D158] shrink-0" />
              <span>In parole semplici: perché hai questo risultato</span>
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
                <XAxis
                  dataKey="name"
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
                  Guida Semplice agli Indici
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Spiegati in parole semplici, senza gergo finanziario complicato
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
                    <p className="text-xs text-zinc-200 leading-relaxed">{item.short}</p>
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
