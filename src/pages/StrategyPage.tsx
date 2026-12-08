import { Link } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatPct } from '../lib/financeMath';
import { PortfolioAnalytics } from '../components/PortfolioAnalytics';
import { PacSimulator } from '../components/PacSimulator';
import { EurAmount } from '../components/EurAmount';

export function StrategyPage() {
  const {
    settings,
    assetGoals,
    totalNetWorth,
    houseFundTotal,
    longTermValue,
    longTermCost,
    longTermPnl,
    pacPlans,
  } = useFinance();

  const houseGoalObj = assetGoals.find((g) => g.slug === 'house');
  const ltGoalObj = assetGoals.find((g) => g.slug === 'long_term');
  const houseLabel = houseGoalObj?.label ?? 'Fondo Casa';
  const ltLabel = ltGoalObj?.label ?? 'Long-Term';

  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const houseGoal = houseGoalObj?.target_eur
    ? Number(houseGoalObj.target_eur)
    : settings?.house_goal_eur ?? 35000;
  const totalPacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);

  const nwPct = nwGoal > 0 ? Math.min(100, (totalNetWorth / nwGoal) * 100) : 0;
  const housePct = houseGoal > 0 ? Math.min(100, (houseFundTotal / houseGoal) * 100) : 0;
  const ltPnlPct = longTermCost > 0 ? longTermPnl / longTermCost : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="lg-page-header">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Strategia &amp; Simulatore PAC
          </h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Asset Allocation dinamica, consigli ETF JustETF, AI Coach, Simulatore Milestone e Performance XIRR/TWR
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

      {/* Strategic Goals KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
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

        <div className="lg-card p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            <span className="truncate">{houseLabel}</span>
            <span className="lg-num text-sky-400">{housePct.toFixed(1)}%</span>
          </div>
          <EurAmount value={houseFundTotal} className="text-lg sm:text-xl font-bold text-white" />
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${housePct}%`,
                backgroundColor: houseGoalObj?.color ?? '#38bdf8',
              }}
            />
          </div>
        </div>

        <div className="lg-card p-4 space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 truncate">
            Capitale {ltLabel}
          </div>
          <div className="flex flex-wrap items-baseline gap-1.5">
            <EurAmount value={longTermValue} className="text-lg sm:text-xl font-bold text-white" />
            <span
              className={`text-xs font-semibold lg-num ${
                longTermPnl >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
              }`}
            >
              ({formatPct(ltPnlPct)})
            </span>
          </div>
          <div className="text-[11px] text-zinc-500">Motore di crescita a lungo termine</div>
        </div>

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

      {/* 1. Asset Allocation, JustETF Advice & AI Coach */}
      <PortfolioAnalytics section="top" />

      {/* 2. Simulatore PAC & Milestone Planner */}
      <PacSimulator />

      {/* 3. Performance Pesata nel Tempo & Benchmark (a fine pagina) */}
      <PortfolioAnalytics section="performance" />
    </div>
  );
}
