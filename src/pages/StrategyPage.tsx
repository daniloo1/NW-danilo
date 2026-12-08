import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Check, ChevronDown, ChevronRight, Copy, Download, FileText } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { computePortfolioPerformance, formatEur, formatPct } from '../lib/financeMath';
import {
  buildFullAiExportReport,
  DEFAULT_INVESTOR_PROFILE,
} from '../lib/portfolioAdvisor';
import { PortfolioAnalytics } from '../components/PortfolioAnalytics';
import { PacSimulator } from '../components/PacSimulator';
import { EurAmount } from '../components/EurAmount';
import type { AllocationScope } from '../types/finance';

export function StrategyPage() {
  const {
    selectedYear,
    settings,
    assetGoals,
    activePositions,
    closedPositions,
    bankAccounts,
    expenses,
    recurringExpenses,
    categories,
    subcategories,
    incomes,
    assetTransactions,
    snapshots,
    totalNetWorth,
    totalLiquidity,
    operationalLiquidityTotal,
    totalInvestmentsValue,
    totalInvestmentsCost,
    totalPortfolioPnl,
    totalRealizedPnl,
    pacPlans,
  } = useFinance();
  const { toast } = useFeedback();

  const savedCfg = settings?.target_allocation_json;
  const initialScope: AllocationScope =
    savedCfg?.scope && savedCfg.scope !== 'investments' ? savedCfg.scope : 'long_term';

  const [activeScope, setActiveScope] = useState<AllocationScope>(initialScope);
  const [strategyMeta, setStrategyMeta] = useState<{
    expectedReturnPct: number;
    horizonYears: number;
    scopeLabel: string;
    activeStrategyLabel: string;
    macroTargets: Record<string, number>;
  }>({
    expectedReturnPct: 6.2,
    horizonYears: savedCfg?.horizonYears ?? 10,
    scopeLabel: 'Long-Term',
    activeStrategyLabel: savedCfg?.activeStrategyLabel ?? '',
    macroTargets: savedCfg?.macroTargets ?? {},
  });

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [exportMenuOpen]);

  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const houseGoal = settings?.house_goal_eur ?? 35000;
  const totalPacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);

  const nwPct = nwGoal > 0 ? Math.min(100, (totalNetWorth / nwGoal) * 100) : 0;

  const dynamicGoalKpis = useMemo(() => {
    const goals =
      assetGoals.length > 0
        ? assetGoals
        : [
            {
              id: 'lt',
              user_id: '',
              slug: 'long_term',
              label: 'Long-Term',
              color: '#30D158',
              target_eur: null,
              sort_order: 0,
            },
            {
              id: 'hs',
              user_id: '',
              slug: 'house',
              label: 'Fondo Casa',
              color: '#38bdf8',
              target_eur: settings?.house_goal_eur ?? 35000,
              sort_order: 1,
            },
          ];
    return goals.map((g) => {
      const taggedPos = activePositions.filter(
        (p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === g.slug,
      );
      const taggedBanks = bankAccounts.filter((b) => (b.goal_tag ?? b.bucket) === g.slug);
      const assetsVal = taggedPos.reduce((a, p) => a + p.marketValueEur, 0);
      const banksVal = taggedBanks.reduce((a, b) => a + Number(b.current_balance), 0);
      const totalVal = assetsVal + banksVal;
      const costVal = taggedPos.reduce((a, p) => a + p.costBasisEur, 0);
      const pnlEur = assetsVal - costVal;
      const pnlPct = costVal > 0 ? pnlEur / costVal : 0;
      const targetEur =
        g.target_eur !== null && Number(g.target_eur) > 0
          ? Number(g.target_eur)
          : g.slug === 'house' && (settings?.house_goal_eur ?? 0) > 0
          ? Number(settings?.house_goal_eur)
          : null;
      const pct = targetEur ? Math.min(100, (totalVal / targetEur) * 100) : null;
      return {
        goal: g,
        totalVal,
        pnlEur,
        pnlPct,
        targetEur,
        pct,
      };
    });
  }, [assetGoals, activePositions, bankAccounts, settings]);

  const buildReport = () => {
    const perf = computePortfolioPerformance({
      transactions: assetTransactions,
      currentMarketValueEur: totalInvestmentsValue,
      snapshots,
      year: selectedYear,
    });
    return buildFullAiExportReport({
      selectedYear,
      nwGoal,
      houseGoal,
      assetGoals,
      bankAccounts,
      activePositions,
      closedPositions,
      pacPlans,
      expenses,
      recurringExpenses,
      categories,
      subcategories,
      incomes,
      snapshots,
      totalNetWorth,
      totalLiquidity,
      operationalLiquidityTotal,
      totalInvestmentsValue,
      totalInvestmentsCost,
      totalPortfolioPnl,
      totalRealizedPnl,
      investorProfile: {
        ...DEFAULT_INVESTOR_PROFILE,
        ...(savedCfg?.investorProfile ?? {}),
      },
      activeScopeLabel: strategyMeta.scopeLabel,
      activeStrategyLabel: strategyMeta.activeStrategyLabel,
      horizonYears: strategyMeta.horizonYears,
      riskProfile: savedCfg?.riskProfile ?? 'bilanciato',
      macroTargets: strategyMeta.macroTargets,
      depositEur: totalPacMonthly,
      perf,
    });
  };

  const handleCopyFullReport = async () => {
    try {
      await navigator.clipboard.writeText(buildReport());
      setExportMenuOpen(false);
      toast({
        message: 'Report completo copiato! Incollalo in qualsiasi AI (ChatGPT, Claude, Gemini, Antigravity).',
        type: 'success',
      });
    } catch {
      toast({ message: 'Impossibile accedere agli appunti del browser.', type: 'error' });
    }
  };

  const handleDownloadFullReport = () => {
    const blob = new Blob([buildReport()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NW_Danilo_Report_AI_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
    toast({ message: 'File report completo (.txt) scaricato', type: 'success' });
  };

  return (
    <div className="space-y-5">
      {/* 1. Header Compatto con Dropdown Esporta AI */}
      <div className="lg-page-header">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Strategia &amp; Simulatore PAC
          </h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Clicca un progetto qui sotto per personalizzarne la strategia in tempo reale
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="lg-btn lg-btn-secondary h-9 px-3 text-xs sm:text-[13px]"
              title="Esporta tutta la situazione finanziaria per ChatGPT, Claude, Gemini o Antigravity"
            >
              <FileText className="h-3.5 w-3.5 text-[#30D158]" />
              <span>Esporta AI</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                  exportMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            {exportMenuOpen && (
              <div className="lg-popover lg-animate-pop absolute right-0 mt-2 w-64 rounded-2xl p-2 z-40 space-y-1">
                <div className="px-2.5 py-1.5 text-[11px] text-zinc-400 leading-snug border-b border-white/[0.06] mb-1">
                  Esporta tutto il sito (profilo, conti, portafoglio, spese, PAC e milestone) per un agente AI.
                </div>
                <button
                  type="button"
                  onClick={handleCopyFullReport}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/[0.08] transition cursor-pointer text-left"
                >
                  <Copy className="h-3.5 w-3.5 text-[#30D158]" />
                  Copia Tutto negli Appunti
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFullReport}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-zinc-200 hover:bg-white/[0.08] transition cursor-pointer text-left"
                >
                  <Download className="h-3.5 w-3.5 text-zinc-400" />
                  Scarica Report (.txt)
                </button>
              </div>
            )}
          </div>

          <Link
            to="/portafoglio"
            className="lg-btn lg-btn-secondary h-9 px-3.5 text-xs sm:text-[13px]"
          >
            <Briefcase className="h-3.5 w-3.5 text-zinc-300" />
            Portafoglio
          </Link>
        </div>
      </div>

      {/* 2. Interactive Project Selector KPI Strip */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Seleziona il progetto da configurare
          </div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px]">
            <span className="text-zinc-400">PAC Attivo:</span>
            <EurAmount
              value={totalPacMonthly}
              decimals={0}
              className="font-bold text-[#30D158]"
            />
            <span className="text-zinc-500">
              /mese • {pacPlans.filter((p) => p.is_active).length} piani
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveScope('total')}
            className={`lg-card group p-3.5 sm:p-4 space-y-1.5 text-left transition-all duration-150 cursor-pointer hover:-translate-y-0.5 ${
              activeScope === 'total'
                ? '!border-white/50 ring-1 ring-white/30 bg-white/[0.06]'
                : 'hover:border-white/25 hover:bg-white/[0.03]'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              <span className="truncate flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-white shrink-0" />
                Totale (NW)
              </span>
              {activeScope === 'total' ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white/15 text-white normal-case tracking-normal shrink-0">
                  <Check className="h-2.5 w-2.5" />
                  Attivo
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-400 group-hover:text-white normal-case tracking-normal shrink-0 transition">
                  Apri
                  <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              )}
            </div>
            <EurAmount value={totalNetWorth} className="text-lg sm:text-xl font-bold text-white" />
            <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all"
                style={{ width: `${nwPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] text-zinc-500 lg-num privacy-blur">
              <span>{nwPct.toFixed(0)}% obiettivo</span>
              <span>{formatEur(nwGoal, 0)}</span>
            </div>
          </button>

          {dynamicGoalKpis.map((item) => {
            const isSelected = activeScope === item.goal.slug;
            return (
              <button
                key={item.goal.id}
                type="button"
                onClick={() => setActiveScope(item.goal.slug)}
                className={`lg-card group p-3.5 sm:p-4 space-y-1.5 text-left transition-all duration-150 cursor-pointer hover:-translate-y-0.5 ${
                  isSelected ? 'ring-1' : 'hover:border-white/25 hover:bg-white/[0.03]'
                }`}
                style={
                  isSelected
                    ? {
                        borderColor: `${item.goal.color}88`,
                        boxShadow: `0 0 0 1px ${item.goal.color}40, inset 0 1px 0 rgba(255,255,255,0.08)`,
                        background: `linear-gradient(180deg, ${item.goal.color}18 0%, rgba(18,18,21,0.96) 100%)`,
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  <span className="flex items-center gap-1.5 truncate">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.goal.color }}
                    />
                    <span className="truncate">{item.goal.label}</span>
                  </span>
                  {isSelected ? (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full normal-case tracking-normal shrink-0"
                      style={{
                        backgroundColor: `${item.goal.color}28`,
                        color: '#ffffff',
                      }}
                    >
                      <Check className="h-2.5 w-2.5" />
                      Attivo
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-400 group-hover:text-white normal-case tracking-normal shrink-0 transition">
                      Apri
                      <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <EurAmount
                    value={item.totalVal}
                    className="text-lg sm:text-xl font-bold text-white"
                  />
                  {item.pct === null && (
                    <span
                      className={`text-xs font-semibold lg-num ${
                        item.pnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      ({formatPct(item.pnlPct)})
                    </span>
                  )}
                </div>
                {item.pct !== null && item.targetEur ? (
                  <>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${item.pct}%`,
                          backgroundColor: item.goal.color,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-500 lg-num privacy-blur">
                      <span style={{ color: item.goal.color }}>{item.pct.toFixed(0)}%</span>
                      <span>Target: {formatEur(item.targetEur, 0)}</span>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-zinc-500 lg-num">
                    {totalNetWorth > 0
                      ? `${((item.totalVal / totalNetWorth) * 100).toFixed(1)}% del NW`
                      : 'Progetto attivo'}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Health Check Strip + Studio Strategia Unificato (Semplice / Avanzata) */}
      <PortfolioAnalytics
        section="top"
        controlledScope={activeScope}
        onScopeChange={setActiveScope}
        onStrategySummaryChange={setStrategyMeta}
      />

      {/* 4. Simulatore PAC & Milestone Planner */}
      <PacSimulator
        activeScope={activeScope}
        strategyExpectedReturnPct={strategyMeta.expectedReturnPct}
        strategyHorizonYears={strategyMeta.horizonYears}
        strategyLabel={strategyMeta.activeStrategyLabel}
        strategyScopeLabel={strategyMeta.scopeLabel}
      />

      {/* 5. Performance Reale (XIRR / TWR & Benchmark) */}
      <PortfolioAnalytics section="performance" controlledScope={activeScope} />
    </div>
  );
}
