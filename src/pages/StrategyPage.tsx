import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatEur, formatPct } from '../lib/financeMath';
import { PortfolioAnalytics } from '../components/PortfolioAnalytics';
import { PacSimulator } from '../components/PacSimulator';
import { EurAmount } from '../components/EurAmount';

export function StrategyPage() {
  const {
    settings,
    assetGoals,
    activePositions,
    bankAccounts,
    totalNetWorth,
    pacPlans,
  } = useFinance();

  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const totalPacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);

  const nwPct = nwGoal > 0 ? Math.min(100, (totalNetWorth / nwGoal) * 100) : 0;

  const dynamicGoalKpis = useMemo(() => {
    const goals =
      assetGoals.length > 0
        ? assetGoals
        : [
            { id: 'lt', user_id: '', slug: 'long_term', label: 'Long-Term', color: '#30D158', target_eur: null, sort_order: 0 },
            { id: 'hs', user_id: '', slug: 'house', label: 'Fondo Casa', color: '#38bdf8', target_eur: settings?.house_goal_eur ?? 35000, sort_order: 1 },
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="lg-page-header">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Strategia &amp; Simulatore PAC
          </h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Profilo investitore, Asset Allocation per progetto, consigli ETF JustETF, Simulatore Milestone ed Export AI
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/portafoglio"
            className="lg-btn lg-btn-secondary h-9 px-3.5 text-xs sm:text-[13px]"
          >
            <Briefcase className="h-3.5 w-3.5 text-zinc-300" />
            Vai al Portafoglio
          </Link>
        </div>
      </div>

      {/* Dynamic Strategic Goals KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 sm:gap-4">
        <div className="lg-card p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            <span>Patrimonio Netto</span>
            <span className="lg-num text-zinc-300">{nwPct.toFixed(1)}%</span>
          </div>
          <EurAmount value={totalNetWorth} className="text-lg sm:text-xl font-bold text-white" />
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-white transition-all"
              style={{ width: `${nwPct}%` }}
            />
          </div>
        </div>

        {dynamicGoalKpis.map((item) => (
          <div key={item.goal.id} className="lg-card p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              <span className="flex items-center gap-1.5 truncate">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: item.goal.color }}
                />
                <span className="truncate">{item.goal.label}</span>
              </span>
              {item.pct !== null && (
                <span className="lg-num shrink-0" style={{ color: item.goal.color }}>
                  {item.pct.toFixed(1)}%
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <EurAmount value={item.totalVal} className="text-lg sm:text-xl font-bold text-white" />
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
                <div className="text-[10px] text-zinc-500 lg-num privacy-blur">
                  Target: {formatEur(item.targetEur, 0)}
                </div>
              </>
            ) : (
              <div className="text-[11px] text-zinc-500 lg-num">
                {totalNetWorth > 0 ? `${((item.totalVal / totalNetWorth) * 100).toFixed(1)}% del NW` : 'Progetto attivo'}
              </div>
            )}
          </div>
        ))}

        <div className="lg-card p-4 space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Flusso PAC Attivo
          </div>
          <div className="flex items-baseline gap-1">
            <EurAmount
              value={totalPacMonthly}
              decimals={0}
              className="text-lg sm:text-xl font-bold text-[#30D158]"
            />
            <span className="text-xs text-zinc-400">/mese</span>
          </div>
          <div className="text-[11px] text-zinc-500">
            {pacPlans.filter((p) => p.is_active).length} piani automatici attivi
          </div>
        </div>
      </div>

      {/* 1. Profilo Personale, Asset Allocation, JustETF & Export AI */}
      <PortfolioAnalytics section="top" />

      {/* 2. Simulatore PAC & Milestone Planner */}
      <PacSimulator />

      {/* 3. Performance Pesata nel Tempo & Benchmark (a fine pagina) */}
      <PortfolioAnalytics section="performance" />
    </div>
  );
}
