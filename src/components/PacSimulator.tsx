import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calculator, Home, Layers, RotateCcw, TrendingUp } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatEur, simulatePacProjection } from '../lib/financeMath';

type PresetType = 'house' | 'long_term' | 'total';

export function PacSimulator() {
  const {
    settings,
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

  const [preset, setPreset] = useState<PresetType>('house');
  const [userEdited, setUserEdited] = useState(false);

  const getActualForPreset = (p: PresetType) => {
    if (p === 'house') {
      return {
        capital: Math.round(houseFundTotal),
        monthly: Math.round(housePacMonthly),
        extra: 2500,
        rate: '3.2',
        yrs: 4,
        target: houseGoal,
      };
    }
    if (p === 'long_term') {
      return {
        capital: Math.round(longTermValue),
        monthly: Math.round(longTermPacMonthly),
        extra: 1500,
        rate: '7.0',
        yrs: 15,
        target: nwGoal,
      };
    }
    return {
      capital: Math.round(totalNetWorth),
      monthly: Math.round(totalPacMonthly),
      extra: 3500,
      rate: '5.0',
      yrs: 10,
      target: nwGoal,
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

  const sim = useMemo(
    () =>
      simulatePacProjection({
        initialCapital: parseFloat(initialCapital) || 0,
        monthlyContribution: parseFloat(monthlyPac) || 0,
        annualExtra: parseFloat(annualExtra) || 0,
        annualReturnPct: parseFloat(annualReturnPct) || 0,
        years,
        targetAmount: parseFloat(targetAmount) || 0,
      }),
    [initialCapital, monthlyPac, annualExtra, annualReturnPct, years, targetAmount],
  );

  return (
    <div className="space-y-6">
      <div className="lg-card p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#0A84FF]" />
              Simulatore &ldquo;Cosa succede se...&rdquo; (PAC &amp; Tredicesima)
            </h2>
            <p className="text-xs text-zinc-400">
              Capitale iniziale e PAC precompilati dai tuoi dati reali (effettivo attuale:{' '}
              <strong className="text-zinc-200 lg-num privacy-blur">{formatEur(actualDefaults.capital, 0)}</strong>)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => applyPreset('house')}
                className={`lg-segmented-btn ${
                  preset === 'house' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                <Home className="h-3.5 w-3.5 text-sky-400" />
                Fondo Casa
              </button>
              <button
                type="button"
                onClick={() => applyPreset('long_term')}
                className={`lg-segmented-btn ${
                  preset === 'long_term' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5 text-[#30D158]" />
                Long-Term
              </button>
              <button
                type="button"
                onClick={() => applyPreset('total')}
                className={`lg-segmented-btn ${
                  preset === 'total' ? 'lg-segmented-btn-active' : ''
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-[#0A84FF]" />
                Patrimonio Totale
              </button>
            </div>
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
            <label className="block text-[11px] text-zinc-400 mb-1">
              Capitale iniziale (€)
            </label>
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
              className="w-full accent-[#0A84FF] mt-3 cursor-pointer"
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

        {/* Result KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Valore Finale ({years} anni)</div>
            <div className="text-lg font-bold text-white lg-num privacy-blur mt-0.5">
              {formatEur(sim.finalValue, 0)}
            </div>
          </div>
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">Capitale Totale Versato</div>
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
            <div className="text-lg font-bold text-[#0A84FF] lg-num mt-0.5">
              {sim.monthsToTarget === null
                ? `Oltre ${years} anni`
                : sim.monthsToTarget === 0
                ? 'Già raggiunto!'
                : `${sim.monthsToTarget} mesi (${(sim.monthsToTarget / 12).toFixed(1)} anni)`}
            </div>
          </div>
        </div>

        {/* Projection Area Chart */}
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sim.points}>
              <defs>
                <linearGradient id="simValGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#30D158" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#30D158" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="label" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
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
                formatter={(val: number) => formatEur(val, 0)}
              />
              <Area
                type="monotone"
                dataKey="value"
                name="Valore Stimato"
                stroke="#30D158"
                strokeWidth={2.5}
                fill="url(#simValGrad)"
              />
              <Area
                type="monotone"
                dataKey="contributed"
                name="Totale Versato"
                stroke="#0A84FF"
                strokeWidth={2}
                fill="transparent"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
