import {
  formatEur,
  formatPct,
  mapAssetToMacroClass,
  type PortfolioPerformanceSummary,
  type RebalanceItemResult,
} from './financeMath';
import type {
  AllocationScope,
  Asset,
  AssetPrice,
  AssetTransaction,
  ComputedPosition,
  InvestorObjective,
  InvestorProfile,
  PacPlan,
  RiskProfile,
} from '../types/finance';

export interface AllocationPreset {
  id: string;
  name: string;
  author: string;
  badge: string;
  horizon: string;
  risk: RiskProfile;
  description: string;
  targets: Record<string, number>;
}

export const ALLOCATION_PRESETS: AllocationPreset[] = [
  {
    id: 'all_equity_world',
    name: '100% Azionario Globale',
    author: 'Massima Crescita',
    badge: 'Dinamico',
    horizon: '15+ anni',
    risk: 'dinamico',
    description: 'Pura crescita composta globale (es. IWDA + EIMI o VWCE) per orizzonti molto lunghi.',
    targets: {
      Azionario: 100,
      'Oro & ETC': 0,
      Crypto: 0,
      'Obbligazioni & Monetario': 0,
      Liquidità: 0,
    },
  },
  {
    id: 'lifestrategy_80_20',
    name: '80/20 Growth',
    author: 'Vanguard LifeStrategy',
    badge: 'Dinamico',
    horizon: '10+ anni',
    risk: 'dinamico',
    description: 'Forte spinta azionaria con un 20% obbligazionario/monetario per smorzare i cali.',
    targets: {
      Azionario: 80,
      'Oro & ETC': 0,
      Crypto: 0,
      'Obbligazioni & Monetario': 20,
      Liquidità: 0,
    },
  },
  {
    id: 'core_satellite',
    name: 'Core-Satellite Crescita',
    author: 'Crescita Long-Term',
    badge: 'Dinamico',
    horizon: '8–15+ anni',
    risk: 'dinamico',
    description: 'Motore azionario globale con 10% oro difensivo e una piccola quota satellite crypto.',
    targets: {
      Azionario: 75,
      'Oro & ETC': 10,
      Crypto: 5,
      'Obbligazioni & Monetario': 10,
      Liquidità: 0,
    },
  },
  {
    id: 'modern_multi_asset',
    name: 'Multi-Asset Moderno',
    author: 'Diversificato + Oro/BTC',
    badge: 'Bilanciato',
    horizon: '6–12 anni',
    risk: 'bilanciato',
    description: 'Equilibrio moderno tra azioni globali (55%), oro fisico (15%), crypto (5%) e monetario/bond (25%).',
    targets: {
      Azionario: 55,
      'Oro & ETC': 15,
      Crypto: 5,
      'Obbligazioni & Monetario': 25,
      Liquidità: 0,
    },
  },
  {
    id: 'classic_60_40',
    name: '60/40 Classico',
    author: 'Bogle / Vanguard',
    badge: 'Bilanciato',
    horizon: '7–15 anni',
    risk: 'bilanciato',
    description: 'Lo standard istituzionale essenziale: 60% crescita azionaria e 40% stabilità obbligazionaria/monetaria.',
    targets: {
      Azionario: 60,
      'Oro & ETC': 0,
      Crypto: 0,
      'Obbligazioni & Monetario': 40,
      Liquidità: 0,
    },
  },
  {
    id: 'golden_butterfly',
    name: 'Golden Butterfly',
    author: 'Tyler (Portfolio Charts)',
    badge: 'Bilanciato',
    horizon: '5–15 anni',
    risk: 'bilanciato',
    description: 'Ottimo compromesso tra crescita e bassa volatilità grazie al 20% in oro come cuscinetto.',
    targets: {
      Azionario: 40,
      'Oro & ETC': 20,
      Crypto: 0,
      'Obbligazioni & Monetario': 40,
      Liquidità: 0,
    },
  },
  {
    id: 'all_weather',
    name: 'All Weather',
    author: 'Ray Dalio',
    badge: 'Difensivo',
    horizon: '5–10 anni',
    risk: 'prudente',
    description: 'Progettato per resistere a ogni stagione economica (inflazione, recessione, crescita).',
    targets: {
      Azionario: 30,
      'Oro & ETC': 15,
      Crypto: 0,
      'Obbligazioni & Monetario': 55,
      Liquidità: 0,
    },
  },
  {
    id: 'permanent',
    name: 'Permanent Portfolio',
    author: 'Harry Browne',
    badge: 'Prudente',
    horizon: '3–10 anni',
    risk: 'prudente',
    description: '4 pilastri uguali al 25%: massima semplicità e protezione dagli shock di mercato.',
    targets: {
      Azionario: 25,
      'Oro & ETC': 25,
      Crypto: 0,
      'Obbligazioni & Monetario': 25,
      Liquidità: 25,
    },
  },
  {
    id: 'house_defensive',
    name: 'Difensivo / Fondo Casa',
    author: 'Obiettivo Breve',
    badge: 'Prudente',
    horizon: '1–5 anni',
    risk: 'prudente',
    description: 'Protezione del capitale con forte quota monetaria (es. XEON) e liquidità pronta all’uso.',
    targets: {
      Azionario: 20,
      'Oro & ETC': 5,
      Crypto: 0,
      'Obbligazioni & Monetario': 50,
      Liquidità: 25,
    },
  },
];

export type StrategyStyle = 'simple' | 'gold' | 'crypto' | 'defensive';

export interface JustEtfRecommendation {
  isin: string;
  ticker: string;
  name: string;
  macroClass: 'Azionario' | 'Oro & ETC' | 'Obbligazioni & Monetario' | 'Crypto';
  ter: string;
  role: string;
  why: string;
  justEtfUrl: string;
  matchKeywords: string[];
}

export const JUSTETF_CATALOG: JustEtfRecommendation[] = [
  {
    isin: 'IE00B4L5Y981',
    ticker: 'IWDA / SWDA',
    name: 'iShares Core MSCI World UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,20%',
    role: 'Core Sviluppati',
    why: 'Il riferimento europeo sui mercati sviluppati (1.400+ aziende, accumulazione, massima liquidità).',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00B4L5Y981',
    matchKeywords: ['IWDA', 'SWDA', 'MSCI WORLD'],
  },
  {
    isin: 'IE00BKM4GZ66',
    ticker: 'EIMI',
    name: 'iShares Core MSCI EM IMI UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,18%',
    role: 'Emergenti',
    why: 'Completa IWDA coprendo i mercati emergenti (Cina, India, Taiwan, Brasile) a costo ridotto.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BKM4GZ66',
    matchKeywords: ['EIMI', 'EMI IMI', 'EM IMI'],
  },
  {
    isin: 'IE00BK5BQT80',
    ticker: 'VWCE',
    name: 'Vanguard FTSE All-World UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,22%',
    role: 'All-in-One Globale',
    why: 'Alternativa a singolo ETF che unisce già sviluppati + emergenti in un solo strumento.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BK5BQT80',
    matchKeywords: ['VWCE', 'ALL-WORLD'],
  },
  {
    isin: 'IE00B4ND3602',
    ticker: 'SGLN / PPFB',
    name: 'iShares Physical Gold ETC',
    macroClass: 'Oro & ETC',
    ter: '0,12%',
    role: 'Oro Fisico Core',
    why: 'Tra gli ETC sull’oro fisico più economici e liquidi in Europa (utile anche per compensare minusvalenze).',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00B4ND3602',
    matchKeywords: ['SGLN', 'PHYSICAL GOLD', 'PPFB'],
  },
  {
    isin: 'JE00B8DFY052',
    ticker: 'GBSE',
    name: 'WisdomTree Physical Gold EUR Hedged',
    macroClass: 'Oro & ETC',
    ter: '0,25%',
    role: 'Oro Coperto EUR',
    why: 'Espone all’oro eliminando il rischio cambio EUR/USD; ideale per chi vuole stabilità in euro.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=JE00B8DFY052',
    matchKeywords: ['GBSE', 'WISDOMTREE GOLD'],
  },
  {
    isin: 'LU0290358497',
    ticker: 'XEON',
    name: 'Xtrackers II EUR Overnight Rate Swap',
    macroClass: 'Obbligazioni & Monetario',
    ter: '0,10%',
    role: 'Monetario / Fondo Casa',
    why: 'Replica il tasso €STR con volatilità quasi nulla e tassazione agevolata (~13% white-list): perfetto per Fondo Casa.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=LU0290358497',
    matchKeywords: ['XEON', 'OVERNIGHT'],
  },
  {
    isin: 'IE00BDBRDM35',
    ticker: 'AGGH / EUNA',
    name: 'iShares Core Global Aggregate Bond EUR Hdg',
    macroClass: 'Obbligazioni & Monetario',
    ter: '0,10%',
    role: 'Obbligazionario Globale',
    why: 'Ampia diversificazione obbligazionaria globale coperta in euro per portafogli 60/40 o All Weather.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BDBRDM35',
    matchKeywords: ['AGGH', 'EUNA', 'AGGREGATE BOND'],
  },
  {
    isin: 'GB00BLD4ZL17',
    ticker: 'BITC / BTC',
    name: 'CoinShares Physical Bitcoin ETP (o BTC Spot)',
    macroClass: 'Crypto',
    ter: '0,25%',
    role: 'Satellite Crypto',
    why: 'Esposizione regolamentata a Bitcoin (o detenzione diretta BTC) per quote satellite 2–5%.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=GB00BLD4ZL17',
    matchKeywords: ['BITCOIN', 'BTC', 'BITC'],
  },
];

export const DEFAULT_INVESTOR_PROFILE: InvestorProfile = {
  age: 28,
  incomeStability: 'fisso',
  emergencyMonthsTarget: 6,
  maxDrawdownComfort: 20,
};

const CORE_ETF_KEYWORDS = [
  'IWDA',
  'SWDA',
  'VWCE',
  'LCWD',
  'SWRD',
  'EIMI',
  'EMIM',
  'EMI IMI',
  'XEON',
  'AGGH',
  'EUNA',
  'SGLN',
  'PPFB',
  'GBSE',
  'GOLD',
  'ETF',
];

export function isCoreDiversifiedAsset(asset: Asset): boolean {
  const hay = `${asset.name} ${asset.ticker_yahoo} ${asset.asset_type}`.toUpperCase();
  if (asset.asset_type === 'Azione') return false;
  return CORE_ETF_KEYWORDS.some((kw) => hay.includes(kw));
}

/**
 * Propaga i pesi di una strategia Macro sui singoli asset realmente detenuti nello scope attivo.
 * Logica Core-First:
 * - Se nella macro-classe sono presenti ETF globali diversificati, assegna a questi la quota prevalente
 *   (85% Core ETF / 15% eventuali azioni singole, oppure 100% Core se presenti solo ETF).
 * - Tra gli ETF Core, gli ETF MSCI World / All-World pesano di più rispetto agli Emergenti (~80/20).
 * - Se nella macro-classe NON ci sono ETF diversificati (es. solo azioni singole in Satelliti),
 *   suddivide il peso in modo bilanciato tra le varie aziende presenti.
 * - Restituisce anche eventuali macro-classi con target > 0 ma senza alcun asset nello scope.
 */
export function distributeMacroTargetsToAssets(
  macroTargets: Record<string, number>,
  scopedPositions: ComputedPosition[],
): {
  assetTargets: Record<string, number>;
  missingMacroClasses: { macroClass: string; targetPct: number }[];
} {
  const byClass = new Map<string, ComputedPosition[]>();
  for (const pos of scopedPositions) {
    const cls = mapAssetToMacroClass(pos.asset.asset_type, pos.asset.name);
    const list = byClass.get(cls) ?? [];
    list.push(pos);
    byClass.set(cls, list);
  }

  const rawTargets: Record<string, number> = {};
  const missingMacroClasses: { macroClass: string; targetPct: number }[] = [];

  for (const [cls, rawPct] of Object.entries(macroTargets)) {
    const pct = Math.max(0, Number(rawPct) || 0);
    if (pct <= 0 || cls === 'Liquidità') continue;
    const positionsInClass = byClass.get(cls) ?? [];
    if (positionsInClass.length === 0) {
      missingMacroClasses.push({ macroClass: cls, targetPct: pct });
      continue;
    }

    const coreList = positionsInClass.filter((p) => isCoreDiversifiedAsset(p.asset));
    const satList = positionsInClass.filter((p) => !isCoreDiversifiedAsset(p.asset));

    const allocateGroup = (group: ComputedPosition[], groupPct: number, isCoreGroup: boolean) => {
      if (group.length === 0 || groupPct <= 0) return;
      if (group.length === 1) {
        rawTargets[group[0].asset.id] = (rawTargets[group[0].asset.id] ?? 0) + groupPct;
        return;
      }
      if (isCoreGroup && cls === 'Azionario') {
        // World / Developed ETFs get 4x priority weight over Emerging Markets ETFs (~80/20 split)
        const weights = group.map((p) => {
          const hay = `${p.asset.name} ${p.asset.ticker_yahoo}`.toUpperCase();
          const isEm = hay.includes('EIMI') || hay.includes('EMI') || hay.includes('EMERG');
          return isEm ? 1 : 4;
        });
        const wSum = weights.reduce((a, b) => a + b, 0);
        group.forEach((p, idx) => {
          rawTargets[p.asset.id] =
            (rawTargets[p.asset.id] ?? 0) + (groupPct * weights[idx]) / wSum;
        });
        return;
      }
      // For multiple single stocks (no Core ETF) or multiple Gold ETCs:
      // blend equal-weight (70%) + current value weight (30%) so diversification improves steadily
      const totalVal = group.reduce((a, p) => a + p.marketValueEur, 0);
      group.forEach((p) => {
        const equalShare = 1 / group.length;
        const valShare = totalVal > 0 ? p.marketValueEur / totalVal : equalShare;
        const share = isCoreGroup ? valShare * 0.5 + equalShare * 0.5 : equalShare * 0.7 + valShare * 0.3;
        rawTargets[p.asset.id] = (rawTargets[p.asset.id] ?? 0) + groupPct * share;
      });
    };

    if (coreList.length > 0 && satList.length > 0) {
      allocateGroup(coreList, pct * 0.85, true);
      allocateGroup(satList, pct * 0.15, false);
    } else if (coreList.length > 0) {
      allocateGroup(coreList, pct, true);
    } else {
      allocateGroup(satList, pct, false);
    }
  }

  // Normalize allocated asset targets to sum to 100% if any positions matched
  const entries = Object.entries(rawTargets);
  const totalAssigned = entries.reduce((a, [, v]) => a + v, 0);
  const assetTargets: Record<string, number> = {};

  if (totalAssigned > 0) {
    let running = 0;
    entries.forEach(([id, val], idx) => {
      if (idx === entries.length - 1) {
        assetTargets[id] = Math.max(0, Number((100 - running).toFixed(1)));
      } else {
        const scaled = Number(((val / totalAssigned) * 100).toFixed(1));
        assetTargets[id] = scaled;
        running += scaled;
      }
    });
  } else {
    scopedPositions.forEach((p) => {
      assetTargets[p.asset.id] = 0;
    });
  }

  return { assetTargets, missingMacroClasses };
}

export interface HealthCheckPill {
  id: string;
  label: string;
  value: string;
  status: 'ok' | 'warning' | 'alert';
  advice: string;
}

export function computeFinancialHealthCheck(params: {
  profile: InvestorProfile;
  avgMonthlyExpenses: number;
  avgMonthlyIncome: number;
  operationalLiquidity: number;
  totalLiquidity: number;
  pacMonthly: number;
  activePositions: ComputedPosition[];
  macroTargets: Record<string, number>;
}): HealthCheckPill[] {
  const {
    profile,
    avgMonthlyExpenses,
    avgMonthlyIncome,
    operationalLiquidity,
    totalLiquidity,
    pacMonthly,
    activePositions,
    macroTargets,
  } = params;

  const pills: HealthCheckPill[] = [];

  // 1. Fondo Emergenza (months covered)
  const monthlyBurn = Math.max(300, avgMonthlyExpenses);
  const totalLiquidBuffer = Math.max(operationalLiquidity, totalLiquidity);
  const monthsCovered = totalLiquidBuffer / monthlyBurn;
  const targetMonths = Math.max(1, profile.emergencyMonthsTarget);
  const efStatus: HealthCheckPill['status'] =
    monthsCovered >= targetMonths
      ? 'ok'
      : monthsCovered >= targetMonths * 0.6
      ? 'warning'
      : 'alert';
  pills.push({
    id: 'emergency',
    label: 'Fondo Emergenza',
    value: `${monthsCovered.toFixed(1)} / ${targetMonths} mesi`,
    status: efStatus,
    advice:
      efStatus === 'ok'
        ? `Cuscinetto liquido adeguato (${formatEur(totalLiquidBuffer, 0)} su ~${formatEur(monthlyBurn, 0)}/m di spese medie).`
        : `Liquidità inferiore al target di ${targetMonths} mesi (~${formatEur(targetMonths * monthlyBurn, 0)}). Prima di aumentare il rischio, rafforza il cuscinetto.`,
  });

  // 2. Sostenibilità PAC vs Risparmio Reale
  const monthlySavings = Math.max(0, avgMonthlyIncome - avgMonthlyExpenses);
  const pacRatio = monthlySavings > 0 ? pacMonthly / monthlySavings : 0;
  const pacStatus: HealthCheckPill['status'] =
    avgMonthlyIncome <= 0
      ? 'warning'
      : pacMonthly <= monthlySavings * 0.95
      ? 'ok'
      : 'warning';
  pills.push({
    id: 'pac_sustain',
    label: 'Sostenibilità PAC',
    value:
      avgMonthlyIncome > 0
        ? `${Math.round(pacRatio * 100)}% del risparmio`
        : `${formatEur(pacMonthly, 0)}/m`,
    status: pacStatus,
    advice:
      avgMonthlyIncome <= 0
        ? 'Inserisci gli stipendi per verificare la sostenibilità automatica del PAC.'
        : pacStatus === 'ok'
        ? `PAC da ${formatEur(pacMonthly, 0)}/m ben coperto dal risparmio medio (~${formatEur(monthlySavings, 0)}/m).`
        : `Il PAC (${formatEur(pacMonthly, 0)}/m) assorbe quasi tutto il risparmio medio (~${formatEur(monthlySavings, 0)}/m): lascia un margine di flessibilità.`,
  });

  // 3. Coerenza Rischio vs Tolleranza Drawdown
  const equityPct = Number(macroTargets['Azionario'] ?? 0) + Number(macroTargets['Crypto'] ?? 0) * 1.5;
  const estMaxDrawdown = Math.round(equityPct * 0.45);
  const ddStatus: HealthCheckPill['status'] =
    estMaxDrawdown <= profile.maxDrawdownComfort + 5
      ? 'ok'
      : estMaxDrawdown <= profile.maxDrawdownComfort + 15
      ? 'warning'
      : 'alert';
  pills.push({
    id: 'drawdown',
    label: 'Stress Drawdown',
    value: `~-${estMaxDrawdown}% vs -${profile.maxDrawdownComfort}%`,
    status: ddStatus,
    advice:
      ddStatus === 'ok'
        ? `La strategia attuale è coerente con la tua soglia di tolleranza (-${profile.maxDrawdownComfort}%).`
        : `In una crisi severa questa allocazione può perdere ~-${estMaxDrawdown}%, sopra la tua soglia (-${profile.maxDrawdownComfort}%). Valuta più obbligazioni/oro.`,
  });

  // 4. Core ETF vs Single-Stock concentration
  const totalInv = activePositions.reduce((a, p) => a + p.marketValueEur, 0);
  const singleStockVal = activePositions
    .filter((p) => p.asset.asset_type === 'Azione')
    .reduce((a, p) => a + p.marketValueEur, 0);
  const singleStockPct = totalInv > 0 ? (singleStockVal / totalInv) * 100 : 0;
  const concStatus: HealthCheckPill['status'] =
    singleStockPct <= 15 ? 'ok' : singleStockPct <= 25 ? 'warning' : 'alert';
  pills.push({
    id: 'core_sat',
    label: 'Azioni Singole',
    value: `${singleStockPct.toFixed(1)}% portafoglio`,
    status: concStatus,
    advice:
      concStatus === 'ok'
        ? 'Ottima disciplina: i titoli singoli restano sotto il 15%, lasciando il motore agli ETF globali.'
        : 'Quota azioni singole sopra il 15%: indirizza i prossimi versamenti sugli ETF globali diversificati.',
  });

  return pills;
}

/** Stima rendimento annuo atteso e volatilità media ponderata di una distribuzione target. */
export function estimateStrategyMetrics(targets: Record<string, number>): {
  expectedReturnPct: number;
  volatilityLabel: 'Bassa' | 'Moderata' | 'Media' | 'Alta';
} {
  const expectedByClass: Record<string, number> = {
    Azionario: 7.5,
    'Oro & ETC': 4.5,
    Crypto: 11.0,
    'Obbligazioni & Monetario': 3.2,
    Liquidità: 1.0,
  };
  const volByClass: Record<string, number> = {
    Azionario: 16,
    'Oro & ETC': 12,
    Crypto: 45,
    'Obbligazioni & Monetario': 3,
    Liquidità: 0,
  };
  let totalW = 0;
  let retSum = 0;
  let volSum = 0;
  for (const [k, w] of Object.entries(targets)) {
    const weight = Math.max(0, Number(w) || 0);
    totalW += weight;
    retSum += weight * (expectedByClass[k] ?? 4.0);
    volSum += weight * (volByClass[k] ?? 8.0);
  }
  const expectedReturnPct = totalW > 0 ? retSum / totalW : 0;
  const avgVol = totalW > 0 ? volSum / totalW : 0;
  const volatilityLabel =
    avgVol < 5 ? 'Bassa' : avgVol < 9.5 ? 'Moderata' : avgVol < 14 ? 'Media' : 'Alta';
  return { expectedReturnPct, volatilityLabel };
}

/** Adatta un preset allo scope corrente (se la Liquidità è esclusa, riscala gli altri pesi a 100%). */
export function adaptPresetToScope(
  targets: Record<string, number>,
  includeLiquidity: boolean,
): Record<string, number> {
  if (includeLiquidity) return { ...targets };
  const keys = Object.keys(targets).filter((k) => k !== 'Liquidità');
  const nonLiqSum = keys.reduce((acc, k) => acc + (targets[k] ?? 0), 0);
  const next: Record<string, number> = { Liquidità: 0 };
  if (nonLiqSum <= 0) {
    keys.forEach((k) => {
      next[k] = 0;
    });
    return next;
  }
  let running = 0;
  keys.forEach((k, idx) => {
    if (idx === keys.length - 1) {
      next[k] = Math.max(0, Math.round(100 - running));
    } else {
      const scaled = Math.round(((targets[k] ?? 0) / nonLiqSum) * 100);
      next[k] = scaled;
      running += scaled;
    }
  });
  return next;
}

export interface MetricGlossaryItem {
  id: string;
  acronym: string;
  title: string;
  short: string;
  detail: string;
  example: string;
}

export const METRICS_GLOSSARY: Record<string, MetricGlossaryItem> = {
  xirr: {
    id: 'xirr',
    acronym: 'XIRR / MWR',
    title: 'Rendimento Annuo Pesato sul Capitale (Money-Weighted Return)',
    short: 'Misura il rendimento annualizzato reale dei tuoi soldi tenendo conto di date e importi di ogni versamento/vendita.',
    detail:
      'A differenza del semplice P&L %, lo XIRR pesa di più i periodi in cui avevi più capitale investito e annualizza il risultato. Per questo, su orizzonti brevi (es. 4–8 mesi di giacenza media), anche un -3% momentaneo può apparire come -6% annualizzato.',
    example: 'Versi 1.000 € a gennaio e a fine anno valgono 1.100 € → XIRR = +10,0%/anno.',
  },
  twr: {
    id: 'twr',
    acronym: 'TWR / Dietz',
    title: 'Rendimento Pesato nel Tempo (Time-Weighted / Modified Dietz)',
    short: 'Misura la performance pura del portafoglio nel singolo anno selezionato, isolata dalla tempistica dei versamenti.',
    detail:
      'Confronta il valore iniziale dell’anno + i flussi netti pesati per i giorni di permanenza con il valore attuale. È il metro usato dai fondi di investimento per confrontarsi in modo equo con gli indici di mercato.',
    example: 'Utile per confrontare il tuo anno 2026 o 2027 con l’andamento puro di MSCI World.',
  },
  realReturn: {
    id: 'realReturn',
    acronym: 'Rendimento Reale',
    title: 'Rendimento Reale (al netto dell’inflazione)',
    short: 'Indica quanto è cresciuto davvero il tuo potere d’acquisto togliendo l’inflazione annua stimata.',
    detail:
      'Formula approssimata: XIRR − Inflazione %. Se il portafoglio cresce meno dell’inflazione, in termini reali stai perdendo potere d’acquisto anche se il saldo nominale sale.',
    example: 'XIRR +7,0% con inflazione 2,2% → Rendimento reale +4,8%/anno.',
  },
  benchmark: {
    id: 'benchmark',
    acronym: 'Delta vs MSCI',
    title: 'Scostamento (Alfa) rispetto al Benchmark MSCI World',
    short: 'Differenza in punti percentuali tra il tuo XIRR e il rendimento medio annuo del benchmark azionario globale (es. IWDA).',
    detail:
      'Un portafoglio diversificato con XEON, oro o obbligazioni ha meno volatilità di un 100% azionario: nei mercati toro può rendere meno di MSCI World, ma protegge meglio nei ribassi.',
    example: 'Tuo XIRR +9% vs MSCI +8,5% → Delta +0,5% (stai battendo il benchmark).',
  },
  pmc: {
    id: 'pmc',
    acronym: 'PMC',
    title: 'Prezzo Medio di Carico',
    short: 'Il prezzo medio ponderato a cui hai acquistato le quote che detieni oggi in portafoglio.',
    detail:
      'Serve per calcolare il P&L non realizzato: (Prezzo Live − PMC) × Quote. Le vendite parziali non modificano il PMC delle quote rimaste.',
    example: 'Compri 1 quota a 100 € e 1 quota a 120 € → PMC = 110 €.',
  },
  rebalance: {
    id: 'rebalance',
    acronym: 'Ribilanciamento',
    title: 'Ribilanciamento Smart (senza vendere)',
    short: 'Indirizza i nuovi versamenti (PAC / liquidità) solo verso gli asset o classi sottopeso rispetto al target.',
    detail:
      'Evita di vendere strumenti in guadagno (risparmiando commissioni e tasse sulle plusvalenze del 26%/12,5%) e ti fa comprare automaticamente di più ciò che al momento pesa meno.',
    example: 'Se Azionario è al 45% ma il target è 60%, il prossimo versamento andrà in Azionario finché non torna al 60%.',
  },
};

export interface DataQualityDiagnostic {
  severity: 'info' | 'warning';
  title: string;
  detail: string;
}

export interface PortfolioDiagnosticsResult {
  xirrExplanation: string;
  topDrags: { name: string; pnlEur: number; pnlPct: number }[];
  topWinners: { name: string; pnlEur: number; pnlPct: number }[];
  issues: DataQualityDiagnostic[];
}

/**
 * Controlla la qualità dei dati (prezzi mancanti/vecchi, asset vuoti, concentrazione)
 * e spiega in modo trasparente perché l'XIRR è positivo o negativo.
 */
export function analyzePortfolioDataQuality(params: {
  assets: Asset[];
  activePositions: ComputedPosition[];
  assetPrices: AssetPrice[];
  assetTransactions: AssetTransaction[];
  perf: PortfolioPerformanceSummary;
  nowMs?: number;
}): PortfolioDiagnosticsResult {
  const { assets, activePositions, assetPrices, assetTransactions, perf } = params;
  const nowMs = params.nowMs ?? Date.now();
  const issues: DataQualityDiagnostic[] = [];

  const priceMap = new Map(assetPrices.map((p) => [p.asset_id, p]));
  const txCountByAsset = new Map<string, number>();
  for (const tx of assetTransactions) {
    txCountByAsset.set(tx.asset_id, (txCountByAsset.get(tx.asset_id) ?? 0) + 1);
  }

  // 1. Missing or zero prices on active positions
  const missingPriceAssets = activePositions.filter((p) => p.livePriceEur <= 0);
  if (missingPriceAssets.length > 0) {
    issues.push({
      severity: 'warning',
      title: 'Prezzi live mancanti',
      detail: `Gli asset ${missingPriceAssets.map((p) => p.asset.name).join(', ')} hanno prezzo 0 € e falsano al ribasso Valore Live e XIRR. Premi "Aggiorna Prezzi Live".`,
    });
  }

  // 2. Stale prices (> 7 days)
  const staleAssets = activePositions.filter((p) => {
    const pr = priceMap.get(p.asset.id);
    if (!pr?.updated_at) return true;
    const ageDays = (nowMs - new Date(pr.updated_at).getTime()) / 86_400_000;
    return ageDays > 7;
  });
  if (staleAssets.length > 0) {
    issues.push({
      severity: 'info',
      title: 'Prezzi non aggiornati da oltre 7 giorni',
      detail: `${staleAssets.length} strumenti (${staleAssets.slice(0, 3).map((a) => a.asset.name).join(', ')}) hanno quotazioni datate.`,
    });
  }

  // 3. Empty active assets (0 qty and 0 transactions — e.g. duplicates)
  const emptyAssets = assets.filter(
    (a) => a.status === 'active' && (txCountByAsset.get(a.id) ?? 0) === 0,
  );
  if (emptyAssets.length > 0) {
    issues.push({
      severity: 'info',
      title: 'Asset vuoti / duplicati rilevati',
      detail: `Presenti ${emptyAssets.length} asset attivi senza movimenti (${emptyAssets.map((a) => a.name).join(', ')}). Non alterano l'XIRR ma puoi pulirli per ordine.`,
    });
  }

  // 4. Single-stock / Crypto concentration > 15%
  const totalInv = activePositions.reduce((a, p) => a + p.marketValueEur, 0);
  const concentrated = activePositions.filter(
    (p) =>
      totalInv > 0 &&
      (p.asset.asset_type === 'Azione' || p.asset.asset_type === 'Crypto') &&
      p.marketValueEur / totalInv > 0.15,
  );
  if (concentrated.length > 0) {
    issues.push({
      severity: 'warning',
      title: 'Concentrazione elevata su titoli singoli / Crypto',
      detail: `${concentrated.map((p) => `${p.asset.name} (${((p.marketValueEur / totalInv) * 100).toFixed(1)}%)`).join(', ')} superano il 15% del portafoglio investito.`,
    });
  }

  // Top drags & top winners explanation
  const sortedByPnl = [...activePositions].sort((a, b) => a.unrealizedPnlEur - b.unrealizedPnlEur);
  const topDrags = sortedByPnl
    .filter((p) => p.unrealizedPnlEur < -1)
    .slice(0, 3)
    .map((p) => ({ name: p.asset.name, pnlEur: p.unrealizedPnlEur, pnlPct: p.unrealizedPnlPct }));
  const topWinners = [...activePositions]
    .sort((a, b) => b.unrealizedPnlEur - a.unrealizedPnlEur)
    .filter((p) => p.unrealizedPnlEur > 1)
    .slice(0, 3)
    .map((p) => ({ name: p.asset.name, pnlEur: p.unrealizedPnlEur, pnlPct: p.unrealizedPnlPct }));

  const netUnrealized = activePositions.reduce((acc, p) => acc + p.unrealizedPnlEur, 0);
  const totalCost = activePositions.reduce((acc, p) => acc + p.costBasisEur, 0);
  const simplePct = totalCost > 0 ? netUnrealized / totalCost : 0;

  let xirrExplanation = 'Dati coerenti: nessun prezzo mancante rilevato.';
  if (perf.xirr !== null) {
    const dragsText =
      topDrags.length > 0
        ? topDrags.map((d) => `${d.name} (${formatEur(d.pnlEur, 0)}, ${formatPct(d.pnlPct)})`).join(', ')
        : 'nessun asset in calo significativo';
    const winnersText =
      topWinners.length > 0
        ? topWinners.map((w) => `${w.name} (+${formatEur(w.pnlEur, 0)}, ${formatPct(w.pnlPct)})`).join(', ')
        : 'nessun asset in guadagno rilevante';

    if (perf.xirr < 0) {
      xirrExplanation = `Il P&L aperto complessivo è ${formatEur(netUnrealized, 0)} (${formatPct(simplePct)}), ma l'annualizzazione sui versamenti recenti porta l'XIRR a ${formatPct(perf.xirr)}. Pesa soprattutto il calo di ${dragsText}, parzialmente compensato da ${winnersText}.`;
    } else {
      xirrExplanation = `Il portafoglio è in guadagno aperto di +${formatEur(netUnrealized, 0)} (${formatPct(simplePct)}), pari a un XIRR di ${formatPct(perf.xirr)}/anno. Trainano la performance ${winnersText}.`;
    }
  }

  return { xirrExplanation, topDrags, topWinners, issues };
}

export interface DynamicAdviceItem {
  tag: string;
  title: string;
  detail: string;
  tone: 'positive' | 'warning' | 'neutral';
}

export function generateDynamicAdvice(params: {
  objective: InvestorObjective;
  objectiveLabel: string;
  riskProfile: RiskProfile;
  horizonYears: number;
  stylePreference?: StrategyStyle;
  scope: AllocationScope;
  totalNetWorth: number;
  totalLiquidity: number;
  houseFundTotal: number;
  houseGoal: number;
  rebalancePlan: RebalanceItemResult[];
  depositEur: number;
}): {
  recommendedPresetId: string;
  recommendedScope: AllocationScope;
  recommendedTargets: Record<string, number>;
  strategyTitle: string;
  actions: DynamicAdviceItem[];
} {
  const {
    objective,
    objectiveLabel,
    riskProfile,
    horizonYears,
    stylePreference = 'gold',
    scope,
    totalNetWorth,
    totalLiquidity,
    houseFundTotal,
    houseGoal,
    rebalancePlan,
    depositEur,
  } = params;

  const isHouseObjective = objective === 'house';
  const isTotalObjective = objective === 'total' || objective === 'hybrid';
  const recommendedScope: AllocationScope = isHouseObjective
    ? 'house'
    : isTotalObjective
    ? 'total'
    : 'long_term';

  let recommendedPresetId = 'core_satellite';
  if (isHouseObjective || horizonYears <= 3) {
    recommendedPresetId = 'house_defensive';
  } else if (riskProfile === 'prudente') {
    recommendedPresetId =
      stylePreference === 'defensive' || horizonYears <= 5 ? 'permanent' : 'all_weather';
  } else if (riskProfile === 'bilanciato') {
    if (stylePreference === 'crypto') {
      recommendedPresetId = 'modern_multi_asset';
    } else if (stylePreference === 'gold') {
      recommendedPresetId = 'golden_butterfly';
    } else if (stylePreference === 'defensive') {
      recommendedPresetId = 'all_weather';
    } else {
      recommendedPresetId = 'classic_60_40';
    }
  } else {
    // Dinamico
    if (stylePreference === 'crypto') {
      recommendedPresetId = 'core_satellite';
    } else if (stylePreference === 'simple' && horizonYears >= 12) {
      recommendedPresetId = 'all_equity_world';
    } else if (stylePreference === 'simple') {
      recommendedPresetId = 'lifestrategy_80_20';
    } else if (stylePreference === 'defensive') {
      recommendedPresetId = 'modern_multi_asset';
    } else {
      recommendedPresetId = horizonYears >= 12 ? 'core_satellite' : 'lifestrategy_80_20';
    }
  }

  const recPreset =
    ALLOCATION_PRESETS.find((p) => p.id === recommendedPresetId) ?? ALLOCATION_PRESETS[0];
  const recommendedIncludeLiquidity = recommendedScope === 'total' || recommendedScope === 'house';
  const recommendedTargets = adaptPresetToScope(recPreset.targets, recommendedIncludeLiquidity);
  const strategyTitle = `${recPreset.name} • ${objectiveLabel} (${horizonYears} anni, ${riskProfile})`;

  const actions: DynamicAdviceItem[] = [];

  // 1. Top underweight action
  const topUnderweight = [...rebalancePlan]
    .filter((r) => r.suggestedDepositEur >= 10)
    .sort((a, b) => b.suggestedDepositEur - a.suggestedDepositEur);
  if (topUnderweight.length > 0 && depositEur > 0) {
    const summary = topUnderweight
      .slice(0, 3)
      .map((r) => `${r.label} (+${formatEur(r.suggestedDepositEur, 0)})`)
      .join(' • ');
    actions.push({
      tag: 'Prossimo Versamento',
      title: `Indirizza ${formatEur(depositEur, 0)} sulle aree sottopeso`,
      detail: `Senza vendere nulla, il riparto ottimale è: ${summary}.`,
      tone: 'positive',
    });
  }

  // 2. Scope insight (Fondo Casa vs Long-Term)
  const liqRatio = totalNetWorth > 0 ? totalLiquidity / totalNetWorth : 0;
  if (scope === 'total' && liqRatio > 0.35 && !isHouseObjective) {
    actions.push({
      tag: 'Liquidità & Scope',
      title: `Liquidità al ${(liqRatio * 100).toFixed(1)}% del patrimonio`,
      detail:
        'La liquidità (incluso eventuale Fondo Casa) sta pesando molto sulle percentuali. Passa allo scope "Long-Term" per bilanciare meglio la parte di crescita.',
      tone: 'warning',
    });
  }

  // 3. House goal progress
  if ((isHouseObjective || isTotalObjective) && houseGoal > 0) {
    const pct = Math.min(100, (houseFundTotal / houseGoal) * 100);
    const rem = Math.max(0, houseGoal - houseFundTotal);
    actions.push({
      tag: 'Obiettivo Casa',
      title: `Fondo Casa al ${pct.toFixed(1)}% (${formatEur(houseFundTotal, 0)} / ${formatEur(houseGoal, 0)})`,
      detail:
        rem > 0
          ? `Mancano ${formatEur(rem, 0)}. Mantieni questa quota su strumenti a bassissima volatilità (es. XEON o conto remunerato).`
          : 'Target Fondo Casa raggiunto! Puoi dirottare il surplus mensile sul portafoglio Long-Term.',
      tone: rem === 0 ? 'positive' : 'neutral',
    });
  }

  // 4. Recommended preset alignment
  actions.push({
    tag: 'Strategia Consigliata',
    title: `Strategia ideale: ${recPreset.name}`,
    detail: `In base a obiettivo (${objectiveLabel}), orizzonte ${horizonYears} anni e profilo ${riskProfile}: ${recPreset.description}`,
    tone: 'neutral',
  });

  return {
    recommendedPresetId,
    recommendedScope,
    recommendedTargets,
    strategyTitle,
    actions,
  };
}

/** Genera un briefing Markdown completo pronto da incollare nella chat Antigravity. */
export function buildAntigravityBriefing(params: {
  selectedYear: number;
  objective: InvestorObjective;
  objectiveLabel?: string;
  riskProfile: RiskProfile;
  horizonYears: number;
  investorProfile?: InvestorProfile;
  healthChecks?: HealthCheckPill[];
  scope: AllocationScope;
  totalNetWorth: number;
  totalLiquidity: number;
  totalInvestmentsValue: number;
  houseFundTotal: number;
  houseGoal: number;
  nwGoal: number;
  perf: PortfolioPerformanceSummary;
  activePositions: ComputedPosition[];
  pacPlans: PacPlan[];
  rebalancePlan: RebalanceItemResult[];
  depositEur: number;
  diagnostics: PortfolioDiagnosticsResult;
}): string {
  const {
    selectedYear,
    objective,
    objectiveLabel,
    riskProfile,
    horizonYears,
    investorProfile,
    healthChecks,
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
  } = params;

  const today = new Date().toISOString().slice(0, 10);
  const pacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((acc, p) => acc + Number(p.monthly_amount_eur), 0);

  const resolvedObjLabel =
    objectiveLabel ??
    (objective === 'house'
      ? 'Fondo Casa'
      : objective === 'long_term'
      ? 'Long-Term'
      : 'Totale');

  const lines: string[] = [
    `# Aggiornamento Portafoglio NW Danilo (${today})`,
    '',
    '## 1. Profilo Personale & Obiettivo',
    `- **Anno focus**: ${selectedYear}`,
    `- **Obiettivo / Categoria**: ${resolvedObjLabel} | **Orizzonte**: ${horizonYears} anni | **Rischio**: ${riskProfile}`,
    ...(investorProfile
      ? [
          `- **Profilo Persona**: Età ${investorProfile.age} anni | Reddito ${investorProfile.incomeStability} | Target Fondo Emergenza ${investorProfile.emergencyMonthsTarget} mesi | Tolleranza Drawdown -${investorProfile.maxDrawdownComfort}%`,
        ]
      : []),
    ...(healthChecks && healthChecks.length > 0
      ? healthChecks.map((h) => `- **Check ${h.label}** [${h.status.toUpperCase()}]: ${h.value} — ${h.advice}`)
      : []),
    `- **Scope allocazione**: ${resolvedObjLabel}`,
    '',
    '## 2. Patrimonio & Performance',
    `- **Patrimonio Netto**: ${formatEur(totalNetWorth)} (Target: ${formatEur(nwGoal, 0)})`,
    `- **Investimenti Live**: ${formatEur(totalInvestmentsValue)} | **Liquidità**: ${formatEur(totalLiquidity)}`,
    `- **Fondo Casa**: ${formatEur(houseFundTotal)} / ${formatEur(houseGoal, 0)}`,
    `- **PAC Mensile attivo**: ${formatEur(pacMonthly, 0)}/mese`,
    `- **XIRR Annualizzato (MWR)**: ${perf.xirr !== null ? formatPct(perf.xirr) : 'N/D'}`,
    `- **Rendimento ${selectedYear} (TWR)**: ${perf.yearModifiedDietz !== null ? formatPct(perf.yearModifiedDietz) : 'N/D'} (Versato ${selectedYear}: ${formatEur(perf.yearInvestedEur, 0)})`,
    '',
    '## 3. Posizioni Attive',
    ...activePositions.map(
      (p) =>
        `- **${p.asset.name}** (${p.asset.ticker_yahoo}, ${p.asset.goal_tag ?? p.asset.bucket ?? 'long_term'}): Valore ${formatEur(p.marketValueEur)} | PMC ${formatEur(p.avgCostEur)} | Live ${formatEur(p.livePriceEur)} | P&L ${p.unrealizedPnlEur >= 0 ? '+' : ''}${formatEur(p.unrealizedPnlEur)} (${formatPct(p.unrealizedPnlPct)})`,
    ),
    '',
    `## 4. Allocazione Attuale vs Target (Versamento ${formatEur(depositEur, 0)})`,
    ...rebalancePlan.map(
      (r) =>
        `- **${r.label}**: Attuale ${r.currentPct.toFixed(1)}% vs Target ${r.targetPct}% (Drift ${r.driftPct >= 0 ? '+' : ''}${r.driftPct.toFixed(1)}%) → Consigliato: +${formatEur(r.suggestedDepositEur, 0)}`,
    ),
    '',
    '## 5. Diagnostica Automatica',
    `- ${diagnostics.xirrExplanation}`,
    ...diagnostics.issues.map((i) => `- [${i.severity.toUpperCase()}] ${i.title}: ${i.detail}`),
    '',
    '---',
    'Analizza la mia situazione attuale e dimmi come procedere questo mese rispetto al mio obiettivo.',
  ];

  return lines.join('\n');
}
