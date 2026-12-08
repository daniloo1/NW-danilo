import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Briefcase, Calculator, Compass, Layers } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatPct } from '../lib/financeMath';
import { PortfolioAnalytics } from '../components/PortfolioAnalytics';
import { PacSimulator } from '../components/PacSimulator';
import { EurAmount } from '../components/EurAmount';

type StrategySection = 'all' | 'strategy' | 'simulator';

export function StrategyPage() {
  const {
    settings,
    totalNetWorth,
    houseFundTotal,
    longTermValue,
    longTermCost,
    longTermPnl,
    pacPlans,
  } = useFinance();

  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [section, setSection] = useState<StrategySection>(
    initialTab === 'simulator' || initialTab === 'strategy' ? initialTab : 'all',
  );

  const nwGoal = settings?.nw_goal_eur ?? 100000;
  const houseGoal = settings?.house_goal_eur ?? 35000;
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
            Asset Allocation dinamica, ribilanciamento smart senza vendere, AI Coach e proiezioni PAC future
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
            <span>Fondo Casa</span>
            <span className="lg-num text-sky-400">{housePct.toFixed(1)}%</span>
          </div>
          <EurAmount value={houseFundTotal} className="text-lg sm:text-xl font-bold text-white" />
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-400 transition-all"
              style={{ width: `${housePct}%` }}
            />
          </div>
        </div>

        <div className="lg-card p-4 space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Capitale Long-Term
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

      {/* Section Switcher */}
      <div className="lg-segmented w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setSection('all')}
          className={`lg-segmented-btn ${section === 'all' ? 'lg-segmented-btn-active' : ''}`}
        >
          <Layers className="h-3.5 w-3.5" />
          Vista Completa
        </button>
        <button
          type="button"
          onClick={() => setSection('strategy')}
          className={`lg-segmented-btn ${section === 'strategy' ? 'lg-segmented-btn-active' : ''}`}
        >
          <Compass className="h-3.5 w-3.5" />
          Strategia &amp; AI Coach
        </button>
        <button
          type="button"
          onClick={() => setSection('simulator')}
          className={`lg-segmented-btn ${section === 'simulator' ? 'lg-segmented-btn-active' : ''}`}
        >
          <Calculator className="h-3.5 w-3.5" />
          Simulatore PAC
        </button>
      </div>

      {(section === 'all' || section === 'strategy') && <PortfolioAnalytics />}
      {(section === 'all' || section === 'simulator') && <PacSimulator />}
    </div>
  );
}
