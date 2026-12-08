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
  CheckCircle2,
  Home,
  Layers,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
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

  const [preset, setPreset] = useState<PresetType>('total');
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
      rate: '5.5',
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

  // House Purchase Milestone Planner
  const [milestoneEnabled, setMilestoneEnabled] = useState<boolean>(true);
  const [milestoneYearInput, setMilestoneYearInput] = useState<string>('3');
  const [milestoneDownPayment, setMilestoneDownPayment] = useState<string>(() => String(houseGoal));
  const [postHousePac, setPostHousePac] = useState<string>(() =>
    String(Math.round(longTermPacMonthly || totalPacMonthly || 500)),
  );

  // Keep synced with live effective portfolio values unless manually edited
  useEffect(() => {
    if (userEdited) return;
    const d = getActualForPreset(preset);
    setInitialCapital(String(d.capital));
    setMonthlyPac(String(d.monthly));
    setTargetAmount(String(d.target));
    setMilestoneDownPayment(String(houseGoal));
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
    if (next === 'total') {
      setMilestoneEnabled(true);
      setPostHousePac(String(Math.round(longTermPacMonthly || d.monthly)));
    } else if (next === 'house') {
      setMilestoneEnabled(false);
    }
  };

  const parsedMilestoneYear = useMemo(() => {
    const n = parseInt(milestoneYearInput, 10);
    if (!Number.isFinite(n)) return 1;
    return Math.max(1, Math.min(years, n));
  }, [milestoneYearInput, years]);

  const sim = useMemo(
    () =>
      simulatePacProjection({
        initialCapital: parseFloat(initialCapital) || 0,
        monthlyContribution: parseFloat(monthlyPac) || 0,
        annualExtra: parseFloat(annualExtra) || 0,
        annualReturnPct: parseFloat(annualReturnPct) || 0,
        years,
        targetAmount: parseFloat(targetAmount) || 0,
        houseMilestone: milestoneEnabled
          ? {
              enabled: true,
              year: parsedMilestoneYear,
              downPaymentEur: parseFloat(milestoneDownPayment) || 0,
              postMonthlyContribution: parseFloat(postHousePac) || 0,
            }
          : undefined,
      }),
    [
      initialCapital,
      monthlyPac,
      annualExtra,
      annualReturnPct,
      years,
      targetAmount,
      milestoneEnabled,
      parsedMilestoneYear,
      milestoneDownPayment,
      postHousePac,
    ],
  );

  return (
    <div className="space-y-6">
      <div className="lg-card p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#30D158]" />
              Simulatore &ldquo;Cosa succede se...&rdquo; &amp; Acquisto Casa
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
            <div className="lg-segmented">
              <button
                type="button"
                onClick={() => applyPreset('house')}
                className={`lg-segmented-btn ${
                  preset === 'house'
                    ? '!bg-sky-500/20 !text-sky-300 !border-sky-500/35'
                    : ''
                }`}
              >
                <Home className="h-3.5 w-3.5 text-sky-400" />
                Fondo Casa
              </button>
              <button
                type="button"
                onClick={() => applyPreset('long_term')}
                className={`lg-segmented-btn ${
                  preset === 'long_term'
                    ? '!bg-[#30D158]/20 !text-[#30D158] !border-[#30D158]/35'
                    : ''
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
                <Layers className="h-3.5 w-3.5 text-zinc-300" />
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

        {/* House Purchase Milestone Planner */}
        <div
          className={`rounded-2xl border p-4 space-y-3.5 transition ${
            milestoneEnabled
              ? 'border-sky-500/30 bg-sky-500/[0.06]'
              : 'border-white/[0.08] bg-white/[0.02]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`h-8 w-8 rounded-xl flex items-center justify-center border ${
                  milestoneEnabled
                    ? 'bg-sky-500/20 border-sky-400/35 text-sky-300'
                    : 'bg-white/[0.05] border-white/[0.08] text-zinc-400'
                }`}
              >
                <Home className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-semibold text-white">
                  Milestone Planner: Acquisto Casa &amp; Impatto sul Patrimonio
                </div>
                <div className="text-[11px] text-zinc-400">
                  Simula l&apos;uscita dell&apos;anticipo casa all&apos;anno scelto e come riparte il patrimonio dopo il rogito
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMilestoneEnabled((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                milestoneEnabled
                  ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                  : 'bg-white/[0.05] border-white/[0.1] text-zinc-300 hover:text-white'
              }`}
            >
              {milestoneEnabled ? 'Milestone Attiva' : 'Attiva Simulazione Casa'}
            </button>
          </div>

          {milestoneEnabled && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-sky-200/80 mb-1">
                    Anno acquisto casa (tra 1–{years} anni)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={milestoneYearInput}
                    onChange={(e) =>
                      setMilestoneYearInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                    }
                    onBlur={() => setMilestoneYearInput(String(parsedMilestoneYear))}
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-sky-200/80 mb-1">
                    Uscita anticipo + spese (€)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={milestoneDownPayment}
                    onChange={(e) => setMilestoneDownPayment(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-sky-200/80 mb-1">
                    PAC mensile post-acquisto (€/mese)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={postHousePac}
                    onChange={(e) => setPostHousePac(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
              </div>

              {sim.milestoneSummary && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-xl bg-black/30 border border-white/[0.08] px-3.5 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                      {sim.milestoneSummary.covered ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#30D158]" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span>Stato all&apos;Anno {sim.milestoneSummary.year}</span>
                    </div>
                    <div
                      className={`text-sm font-bold lg-num mt-0.5 ${
                        sim.milestoneSummary.covered ? 'text-[#30D158]' : 'text-amber-300'
                      }`}
                    >
                      {sim.milestoneSummary.covered
                        ? 'Anticipo coperto al 100%'
                        : `Mancano ${formatEur(sim.milestoneSummary.shortfallEur, 0)}`}
                    </div>
                    <div className="text-[11px] text-zinc-500 lg-num privacy-blur">
                      Capitale prima del rogito: {formatEur(sim.milestoneSummary.balanceBefore, 0)}
                    </div>
                  </div>

                  <div className="rounded-xl bg-black/30 border border-white/[0.08] px-3.5 py-2.5">
                    <div className="text-[11px] text-zinc-400">Patrimonio residuo post-rogito</div>
                    <div className="text-sm font-bold text-white lg-num privacy-blur mt-0.5">
                      {formatEur(sim.milestoneSummary.balanceAfter, 0)}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Resta investito e continua a comporre
                    </div>
                  </div>

                  <div className="rounded-xl bg-black/30 border border-white/[0.08] px-3.5 py-2.5">
                    <div className="text-[11px] text-zinc-400">Confronto a {years} anni</div>
                    <div className="text-sm font-bold text-sky-300 lg-num privacy-blur mt-0.5">
                      {formatEur(sim.finalValue, 0)}
                    </div>
                    <div className="text-[11px] text-zinc-500 lg-num privacy-blur">
                      Senza acquisto casa: {formatEur(sim.baselineFinalValue, 0)}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Result KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="lg-card-nested p-3.5">
            <div className="text-[11px] text-zinc-400">
              Valore Finale ({years} anni{milestoneEnabled ? ', post-casa' : ''})
            </div>
            <div className="text-lg font-bold text-white lg-num privacy-blur mt-0.5">
              {formatEur(sim.finalValue, 0)}
            </div>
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
            <AreaChart data={sim.points} margin={{ top: 14, right: 12, left: 0, bottom: 4 }}>
              <defs>
                <linearGradient id="simValGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#30D158" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#30D158" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="label" stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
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
                itemStyle={{ color: '#f4f4f5' }}
                labelStyle={{ color: '#a1a1aa' }}
                formatter={(val: number) => formatEur(val, 0)}
              />
              {milestoneEnabled && sim.milestoneSummary && (
                <ReferenceLine
                  x={`Anno ${sim.milestoneSummary.year}`}
                  stroke="#38bdf8"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Acquisto Casa (-${formatEur(parseFloat(milestoneDownPayment) || 0, 0)})`,
                    position: 'insideTopRight',
                    fill: '#7dd3fc',
                    fontSize: 11,
                  }}
                />
              )}
              {milestoneEnabled && (
                <Area
                  type="monotone"
                  dataKey="baselineValue"
                  name="Senza Acquisto Casa"
                  stroke="#38bdf8"
                  strokeDasharray="4 4"
                  strokeWidth={1.75}
                  fill="transparent"
                />
              )}
              <Area
                type="monotone"
                dataKey="value"
                name={milestoneEnabled ? 'Con Acquisto Casa' : 'Valore Stimato'}
                stroke="#30D158"
                strokeWidth={2.5}
                fill="url(#simValGrad)"
              />
              <Area
                type="monotone"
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
