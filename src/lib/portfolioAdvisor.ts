import {
  buildExpenseMatrix,
  formatEur,
  formatPct,
  mapAssetToMacroClass,
  MONTH_LABELS,
  type PortfolioPerformanceSummary,
  type RebalanceItemResult,
} from './financeMath';
import type {
  AllocationScope,
  Asset,
  AssetGoal,
  AssetPrice,
  AssetTransaction,
  BankAccount,
  Category,
  ComputedPosition,
  Expense,
  IncomeEntry,
  InvestorObjective,
  InvestorProfile,
  MonthlySnapshot,
  PacPlan,
  RecurringExpense,
  RiskProfile,
  Subcategory,
} from '../types/finance';

export const MACRO_CATALOG = [
  { key: 'Azionario', color: '#30D158' },
  { key: 'Titoli di Stato & BTP', color: '#60a5fa' },
  { key: 'Monetario', color: '#2dd4bf' },
  { key: 'Oro & ETC', color: '#f59e0b' },
  { key: 'Immobiliare (REIT)', color: '#fb7185' },
  { key: 'Crypto', color: '#a855f7' },
  { key: 'Liquidità', color: '#a1a1aa' },
] as const;

export type MacroClassKey = (typeof MACRO_CATALOG)[number]['key'];

/** Converte eventuali vecchie chiavi salvate ("Obbligazioni & Monetario") nella nuova tassonomia. */
export function migrateLegacyMacroTargets(
  raw: Record<string, number> | undefined | null,
): Record<string, number> {
  const next: Record<string, number> = {
    Azionario: 0,
    'Titoli di Stato & BTP': 0,
    Monetario: 0,
    'Oro & ETC': 0,
    'Immobiliare (REIT)': 0,
    Crypto: 0,
    Liquidità: 0,
  };
  if (!raw) return next;
  for (const [k, v] of Object.entries(raw)) {
    const val = Number(v) || 0;
    if (k === 'Obbligazioni & Monetario') {
      next['Titoli di Stato & BTP'] += Math.round(val * 0.6);
      next['Monetario'] += val - Math.round(val * 0.6);
    } else if (k in next) {
      next[k] += val;
    } else {
      next[k] = val;
    }
  }
  return next;
}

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
      'Titoli di Stato & BTP': 0,
      Monetario: 0,
      'Oro & ETC': 0,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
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
    description: 'Forte spinta azionaria con 20% in Titoli di Stato & BTP per ammortizzare i cali.',
    targets: {
      Azionario: 80,
      'Titoli di Stato & BTP': 20,
      Monetario: 0,
      'Oro & ETC': 0,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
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
    description: 'Motore azionario globale, 10% Oro, 10% BTP/Bond e 5% satellite Crypto.',
    targets: {
      Azionario: 75,
      'Titoli di Stato & BTP': 10,
      Monetario: 0,
      'Oro & ETC': 10,
      'Immobiliare (REIT)': 0,
      Crypto: 5,
      Liquidità: 0,
    },
  },
  {
    id: 'modern_multi_asset',
    name: 'Multi-Asset + REIT',
    author: 'Diversificato Globale',
    badge: 'Bilanciato',
    horizon: '7–12 anni',
    risk: 'bilanciato',
    description: 'Azioni globali (50%), Titoli di Stato & BTP (20%), Oro (15%), Immobiliare REIT (10%) e Crypto (5%).',
    targets: {
      Azionario: 50,
      'Titoli di Stato & BTP': 20,
      Monetario: 0,
      'Oro & ETC': 15,
      'Immobiliare (REIT)': 10,
      Crypto: 5,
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
    description: 'Lo standard istituzionale: 60% Azionario globale e 40% Titoli di Stato & BTP.',
    targets: {
      Azionario: 60,
      'Titoli di Stato & BTP': 40,
      Monetario: 0,
      'Oro & ETC': 0,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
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
    description: 'Equilibrio eccellente tra crescita e stabilità: 40% Azioni, 20% BTP/Bond, 20% Monetario, 20% Oro.',
    targets: {
      Azionario: 40,
      'Titoli di Stato & BTP': 20,
      Monetario: 20,
      'Oro & ETC': 20,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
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
    description: 'Resiste a inflazione e recessione: 30% Azioni, 55% Titoli di Stato & BTP, 15% Oro.',
    targets: {
      Azionario: 30,
      'Titoli di Stato & BTP': 55,
      Monetario: 0,
      'Oro & ETC': 15,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
      Liquidità: 0,
    },
  },
  {
    id: 'btp_income_defensive',
    name: 'BTP & Cedole Difensivo',
    author: 'Protezione & Rendita',
    badge: 'Difensivo',
    horizon: '3–7 anni',
    risk: 'prudente',
    description: 'Forte base in Titoli di Stato / BTP (tassazione agevolata 12,5%) e Monetario, con 20% Azionario.',
    targets: {
      Azionario: 20,
      'Titoli di Stato & BTP': 55,
      Monetario: 20,
      'Oro & ETC': 5,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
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
    description: '4 pilastri uguali al 25%: Azioni, BTP/Bond lunghi, Oro e Liquidità/Monetario.',
    targets: {
      Azionario: 25,
      'Titoli di Stato & BTP': 25,
      Monetario: 25,
      'Oro & ETC': 25,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
      Liquidità: 0,
    },
  },
  {
    id: 'house_defensive',
    name: 'Difensivo / Progetto Breve',
    author: 'Obiettivo 1–4 anni',
    badge: 'Prudente',
    horizon: '1–4 anni',
    risk: 'prudente',
    description: 'Protezione massima per anticipo Casa/Auto: Monetario (XEON), BTP brevi e Liquidità pronta.',
    targets: {
      Azionario: 0,
      'Titoli di Stato & BTP': 25,
      Monetario: 50,
      'Oro & ETC': 0,
      'Immobiliare (REIT)': 0,
      Crypto: 0,
      Liquidità: 25,
    },
  },
];

export type StrategyStyle = 'simple' | 'gold' | 'crypto' | 'defensive';

export interface JustEtfRecommendation {
  isin: string;
  ticker: string;
  name: string;
  macroClass: MacroClassKey;
  ter: string;
  role: string;
  why: string;
  justEtfUrl: string;
  matchKeywords: string[];
  minHorizon?: number;
  maxHorizon?: number;
}

export const JUSTETF_CATALOG: JustEtfRecommendation[] = [
  {
    isin: 'IE00B4L5Y981',
    ticker: 'IWDA / SWDA',
    name: 'iShares Core MSCI World UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,20%',
    role: 'Core Sviluppati',
    why: 'Il pilastro europeo sui mercati sviluppati (1.400+ aziende globali, accumulazione).',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00B4L5Y981',
    matchKeywords: ['IWDA', 'SWDA', 'MSCI WORLD'],
    minHorizon: 6,
  },
  {
    isin: 'IE00BK5BQT80',
    ticker: 'VWCE',
    name: 'Vanguard FTSE All-World UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,22%',
    role: 'All-in-One Globale',
    why: 'Unico ETF che unisce paesi sviluppati ed emergenti senza dover ribilanciare a mano.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BK5BQT80',
    matchKeywords: ['VWCE', 'ALL-WORLD'],
    minHorizon: 7,
  },
  {
    isin: 'IE00BKM4GZ66',
    ticker: 'EIMI',
    name: 'iShares Core MSCI EM IMI UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,18%',
    role: 'Emergenti',
    why: 'Completa un ETF World coprendo mercati emergenti (India, Cina, Taiwan, Brasile).',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BKM4GZ66',
    matchKeywords: ['EIMI', 'EMI IMI', 'EM IMI'],
    minHorizon: 8,
  },
  {
    isin: 'IE00BF4RFH31',
    ticker: 'IUSN',
    name: 'iShares MSCI World Small Cap UCITS ETF',
    macroClass: 'Azionario',
    ter: '0,35%',
    role: 'Small Cap Globale',
    why: 'Aggiunge oltre 3.000 aziende medio-piccole globali non presenti in IWDA per extra diversificazione.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BF4RFH31',
    matchKeywords: ['IUSN', 'SMALL CAP', 'ZPRV'],
    minHorizon: 10,
  },
  {
    isin: 'IE00B14X4Q57',
    ticker: 'IBGS / EGV2',
    name: 'iShares € Govt Bond 1-3yr UCITS ETF',
    macroClass: 'Titoli di Stato & BTP',
    ter: '0,15%',
    role: 'Titoli di Stato Brevi (1–3 anni)',
    why: 'Titoli di Stato area Euro a breve scadenza: tassazione agevolata 12,5% e bassissima oscillazione.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00B14X4Q57',
    matchKeywords: ['IBGS', 'EGV2', '1-3YR', 'BTP'],
    maxHorizon: 6,
  },
  {
    isin: 'IE00BH04GL39',
    ticker: 'VGEA',
    name: 'Vanguard EUR Eurozone Government Bond (Acc)',
    macroClass: 'Titoli di Stato & BTP',
    ter: '0,07%',
    role: 'Titoli di Stato Euro Core',
    why: 'Costi bassissimi (0,07%), accumulazione e tassazione agevolata al 12,5%: ideale come spalla difensiva ai mercati azionari.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BH04GL39',
    matchKeywords: ['VGEA', 'EUROZONE GOV', 'XGLE'],
    minHorizon: 4,
  },
  {
    isin: 'IE00BDBRDM35',
    ticker: 'AGGH / EUNA',
    name: 'iShares Core Global Aggregate Bond EUR Hdg',
    macroClass: 'Titoli di Stato & BTP',
    ter: '0,10%',
    role: 'Obbligazionario Globale Coperto',
    why: 'Diversifica su migliaia di bond governativi e corporate mondiali con cambio coperto in euro.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00BDBRDM35',
    matchKeywords: ['AGGH', 'EUNA', 'AGGREGATE BOND'],
    minHorizon: 5,
  },
  {
    isin: 'IE00B0M62X26',
    ticker: 'IBCI',
    name: 'iShares € Inflation Linked Govt Bond',
    macroClass: 'Titoli di Stato & BTP',
    ter: '0,09%',
    role: 'Protezione Inflazione Euro',
    why: 'Titoli di Stato europei indicizzati all’inflazione (stile BTP Italia/Europa) per difendere il potere d’acquisto.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00B0M62X26',
    matchKeywords: ['IBCI', 'INFLATION LINKED'],
    minHorizon: 4,
  },
  {
    isin: 'LU0290358497',
    ticker: 'XEON',
    name: 'Xtrackers II EUR Overnight Rate Swap',
    macroClass: 'Monetario',
    ter: '0,10%',
    role: 'Monetario / Fondo Emergenza',
    why: 'Replica il tasso €STR con volatilità quasi zero e tassazione ~13%: ideale per liquidità parcheggiata o obiettivi brevi.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=LU0290358497',
    matchKeywords: ['XEON', 'OVERNIGHT'],
  },
  {
    isin: 'FR0010510800',
    ticker: 'C3M',
    name: 'Amundi EUR Overnight / EuroMTS Cash 0-6m',
    macroClass: 'Monetario',
    ter: '0,14%',
    role: 'Titoli di Stato 0–6 mesi',
    why: 'Alternativa a replica fisica (solo titoli di Stato europei 0–6 mesi) con tassazione 12,5%.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=FR0010510800',
    matchKeywords: ['C3M', 'SMART', 'CASH 0-6'],
  },
  {
    isin: 'IE00B4ND3602',
    ticker: 'SGLN / PPFB',
    name: 'iShares Physical Gold ETC',
    macroClass: 'Oro & ETC',
    ter: '0,12%',
    role: 'Oro Fisico Core',
    why: 'Tra gli ETC sull’oro fisico più economici in Europa (utile anche per recuperare minusvalenze).',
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
    why: 'Oro fisico con copertura sul cambio EUR/USD per chi preferisce meno oscillazioni valutarie.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=JE00B8DFY052',
    matchKeywords: ['GBSE', 'WISDOMTREE GOLD'],
  },
  {
    isin: 'IE00B1FZS350',
    ticker: 'IWDP / EPRA',
    name: 'iShares Developed Markets Property Yield',
    macroClass: 'Immobiliare (REIT)',
    ter: '0,59%',
    role: 'Immobiliare Globale (REIT)',
    why: 'Permette di esporsi al mercato immobiliare globale senza comprare un secondo immobile fisico.',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=IE00B1FZS350',
    matchKeywords: ['IWDP', 'EPRA', 'REIT', 'PROPERTY'],
    minHorizon: 7,
  },
  {
    isin: 'GB00BLD4ZL17',
    ticker: 'BITC / BTC',
    name: 'CoinShares Physical Bitcoin ETP (o BTC Spot)',
    macroClass: 'Crypto',
    ter: '0,25%',
    role: 'Satellite Crypto',
    why: 'Esposizione regolamentata a Bitcoin per quote satellite contenute (2–5%).',
    justEtfUrl: 'https://www.justetf.com/it/etf-profile.html?isin=GB00BLD4ZL17',
    matchKeywords: ['BITCOIN', 'BTC', 'BITC'],
    minHorizon: 8,
  },
];

export interface PersonalizedEtfItem extends JustEtfRecommendation {
  targetPct: number;
  priorityScore: number;
  whyForYou: string;
}

/**
 * Restituisce SOLO ETF che l'utente NON possiede ancora, selezionati e spiegati
 * dinamicamente in base alla sua strategia attiva, orizzonte, profilo e gap reali.
 */
export function getPersonalizedEtfRecommendations(params: {
  activePositions: ComputedPosition[];
  macroTargets: Record<string, number>;
  horizonYears: number;
  riskProfile: RiskProfile;
  stylePreference: StrategyStyle;
  rebalancePlan: RebalanceItemResult[];
}): PersonalizedEtfItem[] {
  const { activePositions, macroTargets, horizonYears, riskProfile, stylePreference, rebalancePlan } =
    params;

  const ownedHaystacks = activePositions.map((p) =>
    `${p.asset.name} ${p.asset.ticker_yahoo}`.toUpperCase(),
  );
  const ownedClasses = new Set(
    activePositions.map((p) => mapAssetToMacroClass(p.asset.asset_type, p.asset.name)),
  );
  const underweightByClass = new Map(
    rebalancePlan.map((r) => [r.id, r.suggestedDepositEur]),
  );

  // Check if user already has IWDA + EIMI (if so, VWCE is redundant and lower priority)
  const hasWorld = ownedHaystacks.some((h) => h.includes('IWDA') || h.includes('SWDA'));
  const hasEm = ownedHaystacks.some((h) => h.includes('EIMI') || h.includes('EMI IMI'));

  const results: PersonalizedEtfItem[] = [];

  for (const etf of JUSTETF_CATALOG) {
    // 1. Strictly exclude ETFs the user already holds
    const alreadyOwned = ownedHaystacks.some((hay) =>
      etf.matchKeywords.some((kw) => hay.includes(kw.toUpperCase())),
    );
    if (alreadyOwned) continue;

    // Skip redundant VWCE if user already owns both IWDA and EIMI
    if (etf.isin === 'IE00BK5BQT80' && hasWorld && hasEm) continue;

    const targetPct = Number(macroTargets[etf.macroClass] ?? 0);
    const classMissing = !ownedClasses.has(etf.macroClass);
    const suggestedEur = underweightByClass.get(etf.macroClass) ?? 0;

    // Horizon compatibility
    if (etf.minHorizon && horizonYears < etf.minHorizon - 2 && targetPct <= 0) continue;
    if (etf.maxHorizon && horizonYears > etf.maxHorizon + 4 && targetPct <= 0) continue;

    let score = 0;
    if (targetPct > 0) score += 50 + targetPct;
    if (targetPct > 0 && classMissing) score += 60;
    if (suggestedEur > 0) score += 30;
    if (etf.macroClass === 'Titoli di Stato & BTP' && (riskProfile === 'prudente' || stylePreference === 'defensive')) {
      score += 25;
    }
    if (etf.macroClass === 'Immobiliare (REIT)' && targetPct > 0) {
      score += 40;
    }
    if (etf.isin === 'IE00BF4RFH31' && riskProfile === 'dinamico' && horizonYears >= 10) {
      score += 20;
    }

    if (score < 20) continue;

    let whyForYou = etf.why;
    if (targetPct > 0 && classMissing) {
      whyForYou = `La tua strategia prevede ${targetPct}% in ${etf.macroClass}, ma non hai ancora nessuno strumento in questa categoria. ${etf.why}`;
    } else if (suggestedEur >= 20) {
      whyForYou = `Categoria sottopeso (+${formatEur(suggestedEur, 0)} consigliati questo mese). ${etf.why}`;
    } else if (etf.isin === 'IE00BF4RFH31') {
      whyForYou = `Avendo già IWDA + EIMI e un orizzonte di ${horizonYears} anni, aggiunge aziende Small Cap globali assenti dal tuo portafoglio.`;
    }

    results.push({
      ...etf,
      targetPct,
      priorityScore: score,
      whyForYou,
    });
  }

  return results.sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 6);
}

export const DEFAULT_INVESTOR_PROFILE: InvestorProfile = {
  age: 28,
  incomeStability: 'fisso',
  emergencyMonthsTarget: 6,
  maxDrawdownComfort: 20,
  debtBurden: 'nessuno',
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
  'C3M',
  'AGGH',
  'EUNA',
  'VGEA',
  'IBGS',
  'IBCI',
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
 * Motore di allocazione basato sui parametri reali di consulenza finanziaria (Vanguard VLCM / CFA):
 * - Capitale Umano (Età + Stabilità del reddito)
 * - Capacità di Rischio (Orizzonte + Debiti/Impegni fissi + Copertura Fondo Emergenza)
 * - Tolleranza Psicologica (Max Drawdown sopportabile: si applica sempre il minore tra Capacità e Tolleranza!)
 * Ogni modifica ai parametri del profilo aggiorna subito le percentuali consigliate.
 */
export function computeProfileDrivenAllocation(params: {
  profile: InvestorProfile;
  scope: AllocationScope;
  scopeLabel: string;
  horizonYears: number;
  stylePreference: StrategyStyle;
  includeLiquidity: boolean;
  emergencyMonthsCovered: number;
}): {
  targets: Record<string, number>;
  recommendedRisk: RiskProfile;
  effectiveEquityCap: number;
  strategyName: string;
  rationale: string;
} {
  const {
    profile,
    scope,
    scopeLabel,
    horizonYears,
    stylePreference,
    includeLiquidity,
    emergencyMonthsCovered,
  } = params;

  const isShortGoal = scope === 'house' || horizonYears <= 3;

  // 1. Human Capital & Age glide-path
  const ageEquityCapacity = Math.max(20, Math.min(92, 112 - profile.age));

  // 2. Horizon objective cap
  const horizonCap =
    horizonYears <= 2
      ? 0
      : horizonYears <= 4
      ? 20
      : horizonYears <= 6
      ? 45
      : horizonYears <= 9
      ? 65
      : horizonYears <= 14
      ? 85
      : 100;

  // 3. Income stability (bond-like vs equity-like human capital)
  const incomeAdj =
    profile.incomeStability === 'fisso' ? 6 : profile.incomeStability === 'variabile' ? -12 : 0;

  // 4. Debt / fixed commitments capacity adjustment
  const debtAdj =
    profile.debtBurden === 'alto' ? -12 : profile.debtBurden === 'nessuno' ? 4 : 0;

  // 5. Psychological drawdown tolerance cap (strictly lower of capacity vs tolerance)
  const drawdownCap =
    profile.maxDrawdownComfort <= 10 ? 30 : profile.maxDrawdownComfort <= 20 ? 60 : 95;

  const rawCapacityEquity = Math.max(
    0,
    Math.min(100, Math.min(ageEquityCapacity, horizonCap) + incomeAdj + debtAdj),
  );
  let targetEquity = isShortGoal ? Math.min(rawCapacityEquity, 15) : Math.min(rawCapacityEquity, drawdownCap);

  // Emergency fund deficit guard when looking at total wealth
  const emergencyDeficit =
    scope === 'total' && emergencyMonthsCovered < profile.emergencyMonthsTarget;
  if (emergencyDeficit) {
    targetEquity = Math.max(0, targetEquity - 15);
  }

  // Round equity to nearest 5%
  targetEquity = Math.round(targetEquity / 5) * 5;

  // Determine diversifiers based on stylePreference
  let targetCrypto = 0;
  let targetGold = 0;
  let targetReit = 0;
  let targetLiquidity = includeLiquidity ? (isShortGoal || emergencyDeficit ? 25 : 10) : 0;

  if (!isShortGoal) {
    if (stylePreference === 'crypto' && profile.maxDrawdownComfort >= 20 && horizonYears >= 6) {
      targetCrypto = profile.maxDrawdownComfort >= 35 ? 5 : 3;
      targetGold = 10;
    } else if (stylePreference === 'gold') {
      targetGold = targetEquity <= 50 ? 15 : 10;
    } else if (stylePreference === 'defensive') {
      targetGold = 10;
      targetEquity = Math.max(0, targetEquity - 10);
    }
    if (stylePreference === 'gold' && horizonYears >= 8 && targetEquity >= 45 && targetEquity <= 70) {
      targetReit = 5;
    }
  }

  // Ensure sum of risk + diversifiers doesn't exceed 100 - liquidity
  const maxRiskAndDiv = Math.max(0, 100 - targetLiquidity);
  if (targetEquity + targetGold + targetCrypto + targetReit > maxRiskAndDiv) {
    targetEquity = Math.max(0, maxRiskAndDiv - targetGold - targetCrypto - targetReit);
  }

  // Split remaining fixed-income defensive slice between Titoli di Stato & BTP vs Monetario
  const remainingDefensive = Math.max(
    0,
    100 - targetEquity - targetGold - targetCrypto - targetReit - targetLiquidity,
  );
  let targetBtp = 0;
  let targetMonetary = 0;
  if (remainingDefensive > 0) {
    if (isShortGoal || horizonYears <= 4) {
      targetMonetary = Math.round((remainingDefensive * 0.65) / 5) * 5;
      targetBtp = remainingDefensive - targetMonetary;
    } else if (emergencyDeficit) {
      targetMonetary = Math.round((remainingDefensive * 0.5) / 5) * 5;
      targetBtp = remainingDefensive - targetMonetary;
    } else {
      targetBtp = Math.round((remainingDefensive * 0.75) / 5) * 5;
      targetMonetary = remainingDefensive - targetBtp;
    }
  }

  const targets: Record<string, number> = {
    Azionario: targetEquity,
    'Titoli di Stato & BTP': targetBtp,
    Monetario: targetMonetary,
    'Oro & ETC': targetGold,
    'Immobiliare (REIT)': targetReit,
    Crypto: targetCrypto,
    Liquidità: targetLiquidity,
  };

  const recommendedRisk: RiskProfile =
    targetEquity >= 65 ? 'dinamico' : targetEquity >= 35 ? 'bilanciato' : 'prudente';

  const capReason =
    drawdownCap < rawCapacityEquity
      ? `limitata al ${targetEquity}% dalla tua tolleranza al calo (-${profile.maxDrawdownComfort}%)`
      : `calibrata su età (${profile.age} anni), reddito ${profile.incomeStability} e orizzonte di ${horizonYears} anni`;

  const rationale = isShortGoal
    ? `Orizzonte breve (${horizonYears} anni) su ${scopeLabel}: priorità a Monetario (${targetMonetary}%), Titoli di Stato/BTP (${targetBtp}%) e Liquidità (${targetLiquidity}%) per proteggere il capitale.`
    : `Quota azionaria ${capReason}. Parte difensiva divisa tra Titoli di Stato & BTP (${targetBtp}%) e Monetario (${targetMonetary}%)${
        targetGold > 0 ? `, con ${targetGold}% Oro` : ''
      }${targetCrypto > 0 ? ` e ${targetCrypto}% Crypto` : ''}.`;

  return {
    targets,
    recommendedRisk,
    effectiveEquityCap: targetEquity,
    strategyName: `Su Misura (${profile.age}a, -${profile.maxDrawdownComfort}% max) • ${scopeLabel}`,
    rationale,
  };
}

/**
 * Propaga i pesi di una strategia Macro sui singoli asset realmente detenuti nello scope attivo.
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
}): { pills: HealthCheckPill[]; emergencyMonthsCovered: number } {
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

  const monthlyBurn = Math.max(300, avgMonthlyExpenses);
  const totalLiquidBuffer = Math.max(operationalLiquidity, totalLiquidity);
  const emergencyMonthsCovered = totalLiquidBuffer / monthlyBurn;
  const targetMonths = Math.max(1, profile.emergencyMonthsTarget);
  const efStatus: HealthCheckPill['status'] =
    emergencyMonthsCovered >= targetMonths
      ? 'ok'
      : emergencyMonthsCovered >= targetMonths * 0.6
      ? 'warning'
      : 'alert';
  pills.push({
    id: 'emergency',
    label: 'Fondo Emergenza',
    value: `${emergencyMonthsCovered.toFixed(1)} / ${targetMonths} mesi`,
    status: efStatus,
    advice:
      efStatus === 'ok'
        ? `Cuscinetto liquido adeguato (${formatEur(totalLiquidBuffer, 0)} su ~${formatEur(monthlyBurn, 0)}/m di spese medie).`
        : `Liquidità sotto il target di ${targetMonths} mesi (~${formatEur(targetMonths * monthlyBurn, 0)}). Rafforza prima il cuscinetto.`,
  });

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
        : `Il PAC (${formatEur(pacMonthly, 0)}/m) supera o satura il risparmio medio (~${formatEur(monthlySavings, 0)}/m).`,
  });

  const equityPct =
    Number(macroTargets['Azionario'] ?? 0) +
    Number(macroTargets['Immobiliare (REIT)'] ?? 0) * 0.8 +
    Number(macroTargets['Crypto'] ?? 0) * 1.5;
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
        ? `Strategia coerente con la tua soglia psicologica (-${profile.maxDrawdownComfort}%).`
        : `In una crisi severa questa allocazione può perdere ~-${estMaxDrawdown}%, sopra il tuo limite (-${profile.maxDrawdownComfort}%).`,
  });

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

  return { pills, emergencyMonthsCovered };
}

/** Stima rendimento annuo atteso e volatilità media ponderata di una distribuzione target. */
export function estimateStrategyMetrics(targets: Record<string, number>): {
  expectedReturnPct: number;
  volatilityLabel: 'Bassa' | 'Moderata' | 'Media' | 'Alta';
} {
  const expectedByClass: Record<string, number> = {
    Azionario: 7.5,
    'Titoli di Stato & BTP': 3.6,
    Monetario: 2.8,
    'Oro & ETC': 4.5,
    'Immobiliare (REIT)': 6.2,
    Crypto: 11.0,
    Liquidità: 1.0,
    'Obbligazioni & Monetario': 3.2,
  };
  const volByClass: Record<string, number> = {
    Azionario: 16,
    'Titoli di Stato & BTP': 5.5,
    Monetario: 0.8,
    'Oro & ETC': 12,
    'Immobiliare (REIT)': 15,
    Crypto: 45,
    Liquidità: 0,
    'Obbligazioni & Monetario': 3,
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
  const normalized = migrateLegacyMacroTargets(targets);
  if (includeLiquidity) return { ...normalized };
  const keys = Object.keys(normalized).filter((k) => k !== 'Liquidità' && normalized[k] > 0);
  const nonLiqSum = keys.reduce((acc, k) => acc + (normalized[k] ?? 0), 0);
  const next: Record<string, number> = {};
  for (const m of MACRO_CATALOG) next[m.key] = 0;
  if (nonLiqSum <= 0) return next;

  let running = 0;
  keys.forEach((k, idx) => {
    if (idx === keys.length - 1) {
      next[k] = Math.max(0, Math.round(100 - running));
    } else {
      const scaled = Math.round(((normalized[k] ?? 0) / nonLiqSum) * 100);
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

/** Spiegazioni semplicissime, in italiano quotidiano, senza tecnicismi inutili. */
export const METRICS_GLOSSARY: Record<string, MetricGlossaryItem> = {
  xirr: {
    id: 'xirr',
    acronym: 'XIRR (Rendimento Annuo Reale)',
    title: 'Quanto stanno rendendo i tuoi soldi su base annua',
    short: 'È il voto annuale dei tuoi soldi, tenendo conto del giorno esatto in cui hai versato ogni euro.',
    detail:
      'Se metti 1.000 € a novembre e a dicembre perdi 20 € (-2%), su un anno intero quel ritmo equivale a circa -12% annuo. Per questo all’inizio, con versamenti recenti, un piccolo calo sembra più grande del P&L in euro.',
    example: 'Metti 1.000 € il 1° gennaio e a fine anno hai 1.100 € → XIRR = +10% all’anno.',
  },
  twr: {
    id: 'twr',
    acronym: 'TWR (Andamento dell’Anno)',
    title: 'Come si è comportato il tuo portafoglio quest’anno',
    short: 'Misura se gli investimenti scelti sono saliti o scesi quest’anno, ignorando quando hai fatto i versamenti.',
    detail:
      'Serve per fare un confronto giusto con i mercati (es. la borsa mondiale), perché non viene falsato dal fatto che hai versato di più a gennaio o a ottobre.',
    example: 'Se la borsa fa +8% nell’anno e il tuo TWR è +6%, significa che il tuo mix è leggermente più prudente.',
  },
  realReturn: {
    id: 'realReturn',
    acronym: 'Rendimento Reale',
    title: 'Quanto stai guadagnando al netto del caro-vita',
    short: 'È il tuo guadagno vero dopo aver tolto l’inflazione (l’aumento dei prezzi di ogni giorno).',
    detail:
      'Se i prezzi aumentano del 2% all’anno e i tuoi soldi crescono del 5%, il tuo vero potere d’acquisto è cresciuto solo del 3%. Se invece sei sotto lo 0%, i soldi comprano meno cose rispetto a un anno fa.',
    example: 'Rendimento +6% − Inflazione 2% = +4% di ricchezza reale in più.',
  },
  benchmark: {
    id: 'benchmark',
    acronym: 'Confronto MSCI World',
    title: 'Differenza rispetto a un semplice ETF azionario mondiale',
    short: 'Ti dice se il tuo portafoglio sta facendo meglio (+) o peggio (−) rispetto a comprare solo azioni mondiali.',
    detail:
      'Non è una gara da vincere a tutti i costi: se hai XEON, BTP o Oro per proteggerti, quando la borsa vola è normale essere sotto MSCI World, ma quando la borsa crolla perdi molto meno.',
    example: 'Tuo rendimento +6% vs MSCI World +8% → Delta −2% (meno guadagno ma anche meno rischio).',
  },
  pmc: {
    id: 'pmc',
    acronym: 'PMC',
    title: 'Prezzo Medio di Acquisto',
    short: 'Quanto hai pagato in media ogni quota che hai oggi in portafoglio.',
    detail:
      'Se il prezzo attuale è sopra il PMC sei in guadagno; se è sotto sei in perdita momentanea.',
    example: 'Compri 1 quota a 100 € e 1 a 120 € → il tuo PMC è 110 €.',
  },
  rebalance: {
    id: 'rebalance',
    acronym: 'Ribilanciamento Smart',
    title: 'Riportare in equilibrio i pesi senza vendere nulla',
    short: 'Invece di vendere (e pagare tasse), usi i nuovi soldi del PAC per comprare solo ciò che è rimasto indietro.',
    detail:
      'Così compri automaticamente di più gli strumenti rimasti più economici e mantieni il rischio sotto controllo risparmiando tasse e commissioni.',
    example: 'Vuoi 60% Azioni ma sei al 50%: il prossimo versamento va tutto su Azioni finché torni al 60%.',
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

  const missingPriceAssets = activePositions.filter((p) => p.livePriceEur <= 0);
  if (missingPriceAssets.length > 0) {
    issues.push({
      severity: 'warning',
      title: 'Prezzi live mancanti',
      detail: `Gli asset ${missingPriceAssets.map((p) => p.asset.name).join(', ')} hanno prezzo 0 €. Premi "Aggiorna Prezzi Live".`,
    });
  }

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

  const emptyAssets = assets.filter(
    (a) => a.status === 'active' && (txCountByAsset.get(a.id) ?? 0) === 0,
  );
  if (emptyAssets.length > 0) {
    issues.push({
      severity: 'info',
      title: 'Asset vuoti / senza movimenti',
      detail: `Presenti ${emptyAssets.length} asset attivi senza movimenti (${emptyAssets.map((a) => a.name).join(', ')}).`,
    });
  }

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
      xirrExplanation = `In euro stai perdendo ${formatEur(netUnrealized, 0)} (${formatPct(simplePct)}), ma siccome molti versamenti sono recenti il ritmo annualizzato (XIRR) segna ${formatPct(perf.xirr)}. Pesano soprattutto ${dragsText}, compensati in parte da ${winnersText}.`;
    } else {
      xirrExplanation = `In euro sei in guadagno di +${formatEur(netUnrealized, 0)} (${formatPct(simplePct)}), pari a un ritmo annuo (XIRR) di ${formatPct(perf.xirr)}. Trainano soprattutto ${winnersText}.`;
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
    : scope;

  let recommendedPresetId = 'core_satellite';
  if (isHouseObjective || horizonYears <= 3) {
    recommendedPresetId = 'house_defensive';
  } else if (riskProfile === 'prudente') {
    recommendedPresetId =
      stylePreference === 'defensive'
        ? 'btp_income_defensive'
        : horizonYears <= 5
        ? 'permanent'
        : 'all_weather';
  } else if (riskProfile === 'bilanciato') {
    if (stylePreference === 'crypto') {
      recommendedPresetId = 'modern_multi_asset';
    } else if (stylePreference === 'gold') {
      recommendedPresetId = 'golden_butterfly';
    } else if (stylePreference === 'defensive') {
      recommendedPresetId = 'btp_income_defensive';
    } else {
      recommendedPresetId = 'classic_60_40';
    }
  } else {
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

  if ((isHouseObjective || isTotalObjective) && houseGoal > 0) {
    const pct = Math.min(100, (houseFundTotal / houseGoal) * 100);
    const rem = Math.max(0, houseGoal - houseFundTotal);
    actions.push({
      tag: 'Obiettivo Casa',
      title: `Progresso al ${pct.toFixed(1)}% (${formatEur(houseFundTotal, 0)} / ${formatEur(houseGoal, 0)})`,
      detail:
        rem > 0
          ? `Mancano ${formatEur(rem, 0)}. Mantieni questa quota su strumenti a bassissima volatilità (XEON, BTP brevi o conto remunerato).`
          : 'Target raggiunto!',
      tone: rem === 0 ? 'positive' : 'neutral',
    });
  }

  return {
    recommendedPresetId,
    recommendedScope,
    recommendedTargets,
    strategyTitle,
    actions,
  };
}

/**
 * Esporta l'INTERA situazione finanziaria del sito in formato testo strutturato
 * (impostazioni, profilo, obiettivi, conti, portafoglio, PAC, strategie, stipendi, spese, ricorrenti, storico NW, milestone)
 * pronto per essere copiato o scaricato e fornito a qualsiasi agente AI esterno.
 */
export function buildFullAiExportReport(params: {
  selectedYear: number;
  nwGoal: number;
  houseGoal: number;
  assetGoals: AssetGoal[];
  bankAccounts: BankAccount[];
  activePositions: ComputedPosition[];
  closedPositions: ComputedPosition[];
  pacPlans: PacPlan[];
  expenses: Expense[];
  recurringExpenses: RecurringExpense[];
  categories: Category[];
  subcategories: Subcategory[];
  incomes: IncomeEntry[];
  snapshots: MonthlySnapshot[];
  totalNetWorth: number;
  totalLiquidity: number;
  operationalLiquidityTotal: number;
  totalInvestmentsValue: number;
  totalInvestmentsCost: number;
  totalPortfolioPnl: number;
  totalRealizedPnl: number;
  investorProfile?: InvestorProfile;
  healthChecks?: HealthCheckPill[];
  activeScopeLabel?: string;
  activeStrategyLabel?: string;
  horizonYears?: number;
  riskProfile?: RiskProfile;
  macroTargets?: Record<string, number>;
  rebalancePlan?: RebalanceItemResult[];
  depositEur?: number;
  perf?: PortfolioPerformanceSummary;
}): string {
  const {
    selectedYear,
    nwGoal,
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
    investorProfile,
    healthChecks,
    activeScopeLabel,
    activeStrategyLabel,
    horizonYears,
    riskProfile,
    macroTargets,
    rebalancePlan,
    depositEur,
    perf,
  } = params;

  const today = new Date().toISOString().slice(0, 10);
  const goalMap = new Map(assetGoals.map((g) => [g.slug, g.label]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const subMap = new Map(subcategories.map((s) => [s.id, s.name]));
  const assetNameMap = new Map(
    [...activePositions, ...closedPositions].map((p) => [p.asset.id, p.asset.name]),
  );

  // Incomes summary for selectedYear
  const yrIncomes = incomes.filter((i) => i.year === selectedYear);
  const salaryEntries = yrIncomes.filter((i) => i.entry_type === 'salary' && Number(i.amount) > 0);
  const extraEntries = yrIncomes.filter((i) => i.entry_type === 'extra' && Number(i.amount) > 0);
  const totalSalaryYr = salaryEntries.reduce((a, i) => a + Number(i.amount), 0);
  const totalExtraYr = extraEntries.reduce((a, i) => a + Number(i.amount), 0);
  const avgSalary = salaryEntries.length > 0 ? totalSalaryYr / salaryEntries.length : 0;

  // Expense matrix for selectedYear
  const expMatrix = buildExpenseMatrix(expenses, categories, subcategories, selectedYear);
  const avgMonthlySpend = expMatrix.grandTotal / expMatrix.activeMonthCount;

  // Read saved simulator milestones from localStorage if available
  let milestonesLines: string[] = [];
  try {
    const raw = localStorage.getItem('nw-sim-milestones-v1');
    if (raw) {
      const parsed = JSON.parse(raw) as {
        name: string;
        yearInput: string;
        amountInput: string;
        postMonthlyInput: string;
        enabled: boolean;
      }[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        milestonesLines = parsed.map(
          (m) =>
            `- [${m.enabled ? 'ATTIVA' : 'IN PAUSA'}] **${m.name}**: Anno ${m.yearInput} | Uscita ${m.amountInput} €${
              m.postMonthlyInput ? ` | PAC post-evento ${m.postMonthlyInput} €/mese` : ''
            }`,
        );
      }
    }
  } catch {
    // ignore
  }

  const activePacMonthly = pacPlans
    .filter((p) => p.is_active)
    .reduce((a, p) => a + Number(p.monthly_amount_eur), 0);

  const lines: string[] = [
    `# REPORT COMPLETO PATRIMONIO & FINANZA PERSONALE — NW Danilo (${today})`,
    `Anno di riferimento attivo: **${selectedYear}**`,
    '',
    '## 1. PROFILO PERSONALE & IMPOSTAZIONI',
    ...(investorProfile
      ? [
          `- **Età**: ${investorProfile.age} anni`,
          `- **Stabilità Reddito**: ${investorProfile.incomeStability}`,
          `- **Debiti / Impegni Fissi**: ${investorProfile.debtBurden ?? 'nessuno'}`,
          `- **Target Fondo Emergenza**: ${investorProfile.emergencyMonthsTarget} mesi di spese`,
          `- **Tolleranza Calo Massimo (Drawdown)**: -${investorProfile.maxDrawdownComfort}%`,
        ]
      : []),
    `- **Obiettivo Patrimonio Netto Globale**: ${formatEur(nwGoal, 0)} (Attuale: ${formatEur(totalNetWorth)} — ${nwGoal > 0 ? ((totalNetWorth / nwGoal) * 100).toFixed(1) : '0'}%)`,
    ...(healthChecks && healthChecks.length > 0
      ? [
          '',
          '### Check Salute Finanziaria',
          ...healthChecks.map(
            (h) => `- [${h.status.toUpperCase()}] **${h.label}**: ${h.value} — ${h.advice}`,
          ),
        ]
      : []),
    '',
    '## 2. PROGETTI / TAG OBIETTIVO & SALDI ATTUALI',
    ...assetGoals.map((g) => {
      const aVal = activePositions
        .filter((p) => (p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') === g.slug)
        .reduce((a, p) => a + p.marketValueEur, 0);
      const bVal = bankAccounts
        .filter((b) => (b.goal_tag ?? b.bucket) === g.slug)
        .reduce((a, b) => a + Number(b.current_balance), 0);
      const tot = aVal + bVal;
      const targetStr = g.target_eur ? ` / Target ${formatEur(Number(g.target_eur), 0)} (${((tot / Number(g.target_eur)) * 100).toFixed(1)}%)` : '';
      return `- **${g.label}** (slug: \`${g.slug}\`): Totale **${formatEur(tot)}** (Asset ${formatEur(aVal)} + Conti ${formatEur(bVal)})${targetStr}`;
    }),
    `- **Liquidità Operativa (non vincolata a progetti)**: ${formatEur(operationalLiquidityTotal)}`,
    '',
    '## 3. CONTI BANCARI & LIQUIDITÀ',
    `- **Totale Conti Bancari**: ${formatEur(totalLiquidity)}`,
    ...bankAccounts.map(
      (b) =>
        `- **${b.name}**: ${formatEur(b.current_balance)} | Progetto: ${goalMap.get(b.goal_tag ?? b.bucket ?? '') ?? 'Liquidità Operativa'}${b.note ? ` | Nota: ${b.note}` : ''}`,
    ),
    '',
    '## 4. PORTAFOGLIO INVESTIMENTI',
    `- **Valore Investimenti Live**: ${formatEur(totalInvestmentsValue)} | **Costo di Carico**: ${formatEur(totalInvestmentsCost)}`,
    `- **P&L Non Realizzato**: ${totalPortfolioPnl >= 0 ? '+' : ''}${formatEur(totalPortfolioPnl)} (${formatPct(totalInvestmentsCost > 0 ? totalPortfolioPnl / totalInvestmentsCost : 0)})`,
    `- **P&L Realizzato (Vendite chiuse)**: ${totalRealizedPnl >= 0 ? '+' : ''}${formatEur(totalRealizedPnl)}`,
    ...(perf
      ? [
          `- **XIRR Annualizzato (MWR)**: ${perf.xirr !== null ? formatPct(perf.xirr) : 'N/D'} (dal ${perf.firstTxDate ?? 'N/D'})`,
          `- **Rendimento ${selectedYear} (TWR)**: ${perf.yearModifiedDietz !== null ? formatPct(perf.yearModifiedDietz) : 'N/D'} (Versato ${selectedYear}: ${formatEur(perf.yearInvestedEur, 0)})`,
        ]
      : []),
    '',
    '### Posizioni Attive',
    ...activePositions.map((p) => {
      const gName = goalMap.get(p.asset.goal_tag ?? p.asset.bucket ?? 'long_term') ?? 'Long-Term';
      const cls = mapAssetToMacroClass(p.asset.asset_type, p.asset.name);
      const weightNw = totalNetWorth > 0 ? (p.marketValueEur / totalNetWorth) * 100 : 0;
      return `- **${p.asset.name}** (${p.asset.ticker_yahoo} | ${cls} | Progetto: ${gName}): Valore **${formatEur(p.marketValueEur)}** (${weightNw.toFixed(1)}% NW) | Quote ${p.quantity.toFixed(4)} | PMC ${formatEur(p.avgCostEur)} | Live ${formatEur(p.livePriceEur)} | P&L ${p.unrealizedPnlEur >= 0 ? '+' : ''}${formatEur(p.unrealizedPnlEur)} (${formatPct(p.unrealizedPnlPct)})`;
    }),
    ...(closedPositions.length > 0
      ? [
          '',
          '### Posizioni Chiuse',
          ...closedPositions.map(
            (p) =>
              `- **${p.asset.name}** (${p.asset.ticker_yahoo}): P&L Realizzato ${p.realizedPnlEur >= 0 ? '+' : ''}${formatEur(p.realizedPnlEur)}`,
          ),
        ]
      : []),
    '',
    '## 5. PIANI PAC MENSILI PROGRAMMATI',
    `- **Totale PAC Mensile Attivo**: ${formatEur(activePacMonthly, 0)}/mese`,
    ...pacPlans.map(
      (p) =>
        `- [${p.is_active ? 'ATTIVO' : 'PAUSA'}] **${assetNameMap.get(p.asset_id) ?? p.asset_id}**: ${formatEur(p.monthly_amount_eur, 0)}/mese (giorno ${p.execution_day}${p.broker_note ? ` • ${p.broker_note}` : ''})`,
    ),
    '',
    '## 6. STRATEGIA & ASSET ALLOCATION ATTIVA',
    `- **Progetto selezionato**: ${activeScopeLabel ?? 'Long-Term'} | **Rischio**: ${riskProfile ?? 'bilanciato'} | **Orizzonte**: ${horizonYears ?? 10} anni`,
    ...(activeStrategyLabel ? [`- **Strategia applicata**: ${activeStrategyLabel}`] : []),
    ...(macroTargets
      ? [
          `- **Target Macro-Classi**: ${Object.entries(macroTargets)
            .filter(([, pct]) => pct > 0)
            .map(([k, pct]) => `${k} ${pct}%`)
            .join(' • ')}`,
        ]
      : []),
    ...(rebalancePlan && rebalancePlan.length > 0
      ? [
          `### Ribilanciamento su prossimo versamento (${formatEur(depositEur ?? activePacMonthly, 0)})`,
          ...rebalancePlan.map(
            (r) =>
              `- **${r.label}**: Attuale ${r.currentPct.toFixed(1)}% vs Target ${r.targetPct}% (Drift ${r.driftPct >= 0 ? '+' : ''}${r.driftPct.toFixed(1)}%) → Versamento consigliato: +${formatEur(r.suggestedDepositEur, 0)}`,
          ),
        ]
      : []),
    '',
    `## 7. STIPENDI & ENTRATE (${selectedYear})`,
    `- **Totale Stipendi Netti ${selectedYear}**: ${formatEur(totalSalaryYr)} (Media mensile su ${salaryEntries.length} mesi: **${formatEur(avgSalary)}/mese**)`,
    `- **Totale Extra / Tredicesima / Bonus ${selectedYear}**: ${formatEur(totalExtraYr)}`,
    `- **Entrate Totali ${selectedYear}**: ${formatEur(totalSalaryYr + totalExtraYr)}`,
    ...MONTH_LABELS.map((lbl, idx) => {
      const m = idx + 1;
      const sal = yrIncomes
        .filter((i) => i.month === m && i.entry_type === 'salary')
        .reduce((a, i) => a + Number(i.amount), 0);
      const ext = yrIncomes
        .filter((i) => i.month === m && i.entry_type === 'extra')
        .reduce((a, i) => a + Number(i.amount), 0);
      if (sal === 0 && ext === 0) return null;
      return `  - ${lbl}: Stipendio ${formatEur(sal)}${ext > 0 ? ` + Extra ${formatEur(ext)}` : ''}`;
    }).filter((x): x is string => x !== null),
    '',
    `## 8. SPESE & COSTI FISSI (${selectedYear})`,
    `- **Totale Spese ${selectedYear}**: ${formatEur(expMatrix.grandTotal)} (Media su ${expMatrix.activeMonthCount} mesi attivi: **${formatEur(avgMonthlySpend)}/mese**)`,
    `- **Risparmio Medio Mensile Stimato (Stipendio medio − Spese medie)**: ${formatEur(avgSalary - avgMonthlySpend)}/mese`,
    '',
    '### Spese per Categoria & Sottocategoria',
    ...expMatrix.rows
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total)
      .map((r) => {
        const subText = r.subcategories
          .filter((s) => s.total > 0)
          .sort((a, b) => b.total - a.total)
          .map((s) => `${s.name}: ${formatEur(s.total, 0)}`)
          .join(', ');
        return `- **${r.category.name}**: ${formatEur(r.total)} (media ${formatEur(r.monthlyAvg, 0)}/m)${subText ? ` — [${subText}]` : ''}`;
      }),
    ...(recurringExpenses.filter((r) => r.is_active).length > 0
      ? [
          '',
          '### Spese Ricorrenti Fisse Attive',
          ...recurringExpenses
            .filter((r) => r.is_active)
            .map(
              (r) =>
                `- **${catMap.get(r.category_id) ?? 'Spesa'}**${r.subcategory_id ? ` / ${subMap.get(r.subcategory_id) ?? ''}` : ''}: ${formatEur(r.amount)}/mese (giorno ${r.day_of_month}${r.notes ? ` • ${r.notes}` : ''})`,
            ),
        ]
      : []),
    ...(milestonesLines.length > 0
      ? ['', '## 9. MILESTONE FUTURE SIMULATE', ...milestonesLines]
      : []),
    ...(snapshots.length > 0
      ? [
          '',
          '## 10. STORICO PATRIMONIO NETTO (ULTIMI 12 SNAPSHOT)',
          ...snapshots
            .slice(-12)
            .map(
              (s) =>
                `- ${s.snapshot_month}: NW **${formatEur(s.total_nw_eur)}** (Investimenti ${formatEur(s.total_investments_eur)} + Liquidità ${formatEur(s.total_liquidity_eur)})`,
            ),
        ]
      : []),
    '',
    '---',
    '## ISTRUZIONI PER L’AGENTE AI',
    'Comportati come un consulente finanziario indipendente (fee-only, fiscalità italiana). Analizza in modo concreto e personalizzato la mia situazione completa sopra riportata: verifica la coerenza tra i miei obiettivi/progetti (orizzonti brevi vs lungo termine), la sostenibilità del PAC rispetto a stipendi e spese reali, il fondo di emergenza, il rischio/diversificazione del portafoglio e dimmi esattamente come allocare i risparmi dei prossimi mesi.',
  ];

  return lines.join('\n');
}
