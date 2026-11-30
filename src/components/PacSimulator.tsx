import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calculator, Home, TrendingUp } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { formatEur, simulatePacProjection } from '../lib/financeMath';

export function PacSimulator() {
  const {
    settings,
    houseFundTotal,
    housePacMonthly,
    longTermValue,
    longTermPacMonthly,
  } = useFinance();

  const houseGoal = settings?.house_goal_eur ?? 35000;

  const [preset, setPreset] = useState<'house' | 'long_term'>('house');
  const [initialCapital, setInitialCapital] = useState<string>(() =>
    String(Math.round(houseFundTotal || 13800)),
  );
  const [monthlyPac, setMonthlyPac] = useState<string>(() =>
    String(Math.round(housePacMonthly || 850)),
  );
  const [annualExtra, setAnnualExtra] = useState<string>('2500');
  const [annualReturnPct, setAnnualReturnPct] = useState<string>('3.2');
  const [years, setYears] = useState<number>(4);
  const [targetAmount, setTargetAmount] = useState<string>(() => String(houseGoal));

  const applyPreset = (next: 'house' | 'long_term') => {
    setPreset(next);
    if (next === 'house') {
      setInitialCapital(String(Math.round(houseFundTotal)));
      setMonthlyPac(String(Math.round(housePacMonthly || 850)));
      setAnnualExtra('2500');
      setAnnualReturnPct('3.2');
      setYears(4);
      setTargetAmount(String(houseGoal));
    } else {
      setInitialCapital(String(Math.round(longTermValue)));
      setMonthlyPac(String(Math.round(longTermPacMonthly || 240)));
      setAnnualExtra('1500');
      setAnnualReturnPct('7.0');
      setYears(15);
      setTargetAmount(String(settings?.nw_goal_eur ?? 100000));
    }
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
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Calculator className="h-4 w-4 text-indigo-400" />
              Simulatore &ldquo;Cosa succede se...&rdquo; (PAC &amp; Tredicesima)
            </h2>
            <p className="text-xs text-slate-400">
              Proietta l&apos;effetto di PAC mensile + quota tredicesima annuale sui tuoi dati reali
            </p>
          </div>
          <div className="flex gap-1.5 rounded-xl bg-slate-950 border border-slate-800 p-1 w-fit">
            <button
              type="button"
              onClick={() => applyPreset('house')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                preset === 'house' ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              Fondo Casa
            </button>
            <button
              type="button"
              onClick={() => applyPreset('long_term')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
                preset === 'long_term'
                  ? 'bg-emerald-500 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Long-Term
            </button>
          </div>
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Capitale iniziale (€)</label>
            <input
              type="number"
              value={initialCapital}
              onChange={(e) => setInitialCapital(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">PAC mensile (€)</label>
            <input
              type="number"
              value={monthlyPac}
              onChange={(e) => setMonthlyPac(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Extra Tredicesima/anno (€)</label>
            <input
              type="number"
              value={annualExtra}
              onChange={(e) => setAnnualExtra(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Rendimento annuo (%)</label>
            <input
              type="number"
              step="0.1"
              value={annualReturnPct}
              onChange={(e) => setAnnualReturnPct(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Orizzonte: {years} anni</label>
            <input
              type="range"
              min={1}
              max={30}
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="w-full accent-indigo-500 mt-2.5 cursor-pointer"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Target (€)</label>
            <input
              type="number"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
          </div>
        </div>

        {/* Result KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
            <div className="text-[11px] text-slate-400">Valore Finale ({years} anni)</div>
            <div className="text-lg font-bold text-white font-mono mt-0.5">
              {formatEur(sim.finalValue, 0)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
            <div className="text-[11px] text-slate-400">Capitale Totale Versato</div>
            <div className="text-lg font-bold text-slate-200 font-mono mt-0.5">
              {formatEur(sim.totalContributed, 0)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
            <div className="text-[11px] text-slate-400">Interessi / Rendimento</div>
            <div className="text-lg font-bold text-emerald-400 font-mono mt-0.5">
              +{formatEur(sim.totalGain, 0)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
            <div className="text-[11px] text-slate-400">Raggiungimento Target</div>
            <div className="text-lg font-bold text-sky-300 font-mono mt-0.5">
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
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '12px',
                  color: '#f8fafc',
                }}
                itemStyle={{ color: '#f8fafc' }}
                labelStyle={{ color: '#94a3b8' }}
                formatter={(val: number) => formatEur(val, 0)}
              />
              <Area
                type="monotone"
                dataKey="value"
                name="Valore Stimato"
                stroke="#10b981"
                strokeWidth={2.5}
                fill="url(#simValGrad)"
              />
              <Area
                type="monotone"
                dataKey="contributed"
                name="Totale Versato"
                stroke="#6366f1"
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
