import { describe, expect, it } from 'vitest';
import {
  buildExpenseMatrix,
  calculateSellPreview,
  computePortfolioPerformance,
  computePortfolioPositions,
  computeRebalancePlan,
  computeXirr,
  estimateGoalTimeline,
  simulatePacProjection,
} from './financeMath';
import {
  adaptPresetToScope,
  ALLOCATION_PRESETS,
  computeFinancialHealthCheck,
  computeProfileDrivenAllocation,
  DEFAULT_INVESTOR_PROFILE,
  distributeMacroTargetsToAssets,
} from './portfolioAdvisor';
import type { Asset, AssetPrice, AssetTransaction, Category, Expense, Subcategory } from '../types/finance';

describe('computePortfolioPositions & scalable buy/sell logic', () => {
  const baseAsset: Asset = {
    id: 'asset-1',
    user_id: 'u1',
    name: 'IWDA',
    ticker_yahoo: 'IWDA.AS',
    ticker_gf: 'AMS:IWDA',
    asset_type: 'ETF',
    quote_currency: 'EUR',
    status: 'active',
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
  };

  const prices: AssetPrice[] = [
    {
      asset_id: 'asset-1',
      user_id: 'u1',
      price_native: 130,
      currency: 'EUR',
      price_eur: 130,
      fx_rate_to_eur: 1,
      updated_at: '2026-11-30T10:00:00Z',
    },
  ];

  it('computes weighted average cost across multiple buys, preserves PMC on partial sell, and closes at 0', () => {
    const txs: AssetTransaction[] = [
      {
        id: 't1',
        user_id: 'u1',
        asset_id: 'asset-1',
        tx_date: '2026-01-10',
        tx_type: 'BUY',
        tag: 'PAC',
        quantity: 10,
        unit_price_eur: 100,
        total_amount_eur: 1000,
        realized_pnl_eur: null,
        notes: null,
        created_at: '2026-01-10T00:00:00Z',
      },
      {
        id: 't2',
        user_id: 'u1',
        asset_id: 'asset-1',
        tx_date: '2026-02-10',
        tx_type: 'BUY',
        tag: 'PAC',
        quantity: 10,
        unit_price_eur: 120,
        total_amount_eur: 1200,
        realized_pnl_eur: null,
        notes: null,
        created_at: '2026-02-10T00:00:00Z',
      },
      {
        id: 't3',
        user_id: 'u1',
        asset_id: 'asset-1',
        tx_date: '2026-03-10',
        tx_type: 'SELL',
        tag: 'Partial Sell',
        quantity: 5,
        unit_price_eur: 130,
        total_amount_eur: 650,
        realized_pnl_eur: 100,
        notes: null,
        created_at: '2026-03-10T00:00:00Z',
      },
    ];

    const [pos] = computePortfolioPositions([baseAsset], txs, prices);
    expect(pos.quantity).toBe(15);
    expect(pos.avgCostEur).toBeCloseTo(110, 4);
    expect(pos.costBasisEur).toBeCloseTo(1650, 4);
    expect(pos.marketValueEur).toBeCloseTo(1950, 4);
    expect(pos.unrealizedPnlEur).toBeCloseTo(300, 4);
    expect(pos.realizedPnlEur).toBeCloseTo(100, 4);
    expect(pos.isClosed).toBe(false);

    // Sell remaining 15 shares
    const preview = calculateSellPreview(pos.quantity, pos.avgCostEur, 15, 130);
    expect(preview.isFullExit).toBe(true);
    expect(preview.realizedPnlEur).toBeCloseTo(300, 4);

    const fullCloseTxs: AssetTransaction[] = [
      ...txs,
      {
        id: 't4',
        user_id: 'u1',
        asset_id: 'asset-1',
        tx_date: '2026-04-01',
        tx_type: 'SELL',
        tag: 'Full Exit',
        quantity: 15,
        unit_price_eur: 130,
        total_amount_eur: 1950,
        realized_pnl_eur: 300,
        notes: null,
        created_at: '2026-04-01T00:00:00Z',
      },
    ];
    const [closedPos] = computePortfolioPositions([baseAsset], fullCloseTxs, prices);
    expect(closedPos.quantity).toBe(0);
    expect(closedPos.costBasisEur).toBe(0);
    expect(closedPos.realizedPnlEur).toBeCloseTo(400, 4);
    expect(closedPos.isClosed).toBe(true);
  });
});

describe('buildExpenseMatrix', () => {
  it('aggregates expenses by category and subcategory across 12 months', () => {
    const cats: Category[] = [
      { id: 'c1', user_id: 'u1', name: 'Cibo', color: '#10b981', sort_order: 0, is_active: true },
    ];
    const subs: Subcategory[] = [
      { id: 's1', user_id: 'u1', category_id: 'c1', name: 'Ristoranti', sort_order: 0, is_active: true },
      { id: 's2', user_id: 'u1', category_id: 'c1', name: 'Supermercato', sort_order: 1, is_active: true },
    ];
    const exps: Expense[] = [
      {
        id: 'e1',
        user_id: 'u1',
        expense_date: '2026-04-17',
        category_id: 'c1',
        subcategory_id: 's1',
        payment_method_id: null,
        amount: 27,
        notes: null,
        recurring_expense_id: null,
        occurrence_month: null,
        created_at: '',
      },
      {
        id: 'e2',
        user_id: 'u1',
        expense_date: '2026-11-12',
        category_id: 'c1',
        subcategory_id: 's2',
        payment_method_id: null,
        amount: 14,
        notes: null,
        recurring_expense_id: null,
        occurrence_month: null,
        created_at: '',
      },
    ];

    const matrix = buildExpenseMatrix(exps, cats, subs, 2026);
    expect(matrix.grandTotal).toBe(41);
    expect(matrix.monthlyTotals[3]).toBe(27); // April (index 3)
    expect(matrix.monthlyTotals[10]).toBe(14); // November (index 10)
    expect(matrix.rows[0].subcategories[0].total).toBe(27);
    expect(matrix.rows[0].subcategories[1].total).toBe(14);
  });
});

describe('simulatePacProjection', () => {
  it('simulates monthly PAC plus annual extra contribution and finds monthsToTarget', () => {
    const res = simulatePacProjection({
      initialCapital: 10000,
      monthlyContribution: 500,
      annualExtra: 1000,
      annualReturnPct: 0,
      years: 2,
      targetAmount: 16000,
    });
    expect(res.points).toHaveLength(3); // Oggi, Anno 1, Anno 2
    expect(res.totalContributed).toBe(10000 + 500 * 24 + 1000 * 2);
    expect(res.finalValue).toBeCloseTo(24000, 2);
    expect(res.totalGain).toBeCloseTo(0, 2);
    expect(res.monthsToTarget).toBe(12); // Month 12: 10000 + 6000 = 16000 (+1000 extra = 17000 >= 16000)
  });

  it('simulates house purchase milestone outflow and post-purchase PAC redirection', () => {
    const res = simulatePacProjection({
      initialCapital: 20000,
      monthlyContribution: 1000,
      annualExtra: 0,
      annualReturnPct: 0,
      years: 4,
      houseMilestone: {
        enabled: true,
        year: 2,
        downPaymentEur: 35000,
        postMonthlyContribution: 500,
      },
    });
    // At year 2: 20000 + 24*1000 = 44000 -> -35000 = 9000 remaining
    expect(res.milestoneSummary).not.toBeNull();
    expect(res.milestoneSummary!.covered).toBe(true);
    expect(res.milestoneSummary!.balanceBefore).toBeCloseTo(44000, 2);
    expect(res.milestoneSummary!.balanceAfter).toBeCloseTo(9000, 2);
    // Years 3-4: 9000 + 24*500 = 21000
    expect(res.finalValue).toBeCloseTo(21000, 2);
    // Baseline without house: 20000 + 48*1000 = 68000
    expect(res.baselineFinalValue).toBeCloseTo(68000, 2);
    expect(res.realFinalValue).toBeLessThan(res.finalValue);
  });

  it('tracks independent counterfactual projection branches for multiple milestones', () => {
    const res = simulatePacProjection({
      initialCapital: 20000,
      monthlyContribution: 1000,
      annualExtra: 0,
      annualReturnPct: 0,
      years: 5,
      milestones: [
        {
          id: 'car',
          name: 'Auto Nuova',
          year: 1,
          amountEur: 18000,
          color: '#f59e0b',
          enabled: true,
        },
        {
          id: 'house',
          name: 'Acquisto Casa',
          year: 3,
          amountEur: 30000,
          color: '#38bdf8',
          enabled: true,
        },
      ],
    });

    const p0 = res.points.find((p) => p.yearFloat === 0)!;
    const p1Pre = res.points.find((p) => p.yearFloat === 0.999)!;
    const p2 = res.points.find((p) => p.yearFloat === 2)!;
    const p3Pre = res.points.find((p) => p.yearFloat === 2.999)!;
    const p5 = res.points.find((p) => p.yearFloat === 5)!;

    // Before Year 1: no branches exist
    expect(p0.milestoneBranches).toBeUndefined();
    // At Year 1 pre-drop: 'car' branch starts at 32000, 'house' not yet started
    expect(p1Pre.milestoneBranches?.car).toBe(32000);
    expect(p1Pre.milestoneBranches?.house).toBeUndefined();
    // At Year 2: 'car' = 44000, 'house' still undefined
    expect(p2.milestoneBranches?.car).toBe(44000);
    expect(p2.milestoneBranches?.house).toBeUndefined();
    // At Year 3 pre-drop: 'house' branch starts right at pre-drop balance (32000 - 18000 + 24000 = 38000)
    expect(p3Pre.milestoneBranches?.house).toBe(38000);
    // At Year 5:
    // - Without Car (and House): 20000 + 60*1000 = 80000
    // - With Car, without House: 38000 + 24*1000 = 62000
    // - With Both: 8000 + 24*1000 = 32000
    expect(p5.milestoneBranches?.car).toBe(80000);
    expect(p5.milestoneBranches?.house).toBe(62000);
    expect(p5.value).toBe(32000);
    expect(p5.milestoneRealBranches?.house).toBeLessThan(p5.milestoneBranches!.house);
  });

  it('propagates macro targets to individual assets prioritizing Core ETFs over single stocks', () => {
    const mkPos = (id: string, name: string, ticker: string, type: string, val: number) => ({
      asset: {
        id,
        user_id: 'u1',
        name,
        ticker_yahoo: ticker,
        ticker_gf: null,
        asset_type: type,
        quote_currency: 'EUR',
        status: 'active' as const,
        notes: null,
        created_at: '',
      },
      quantity: 10,
      avgCostEur: val / 10,
      costBasisEur: val,
      livePriceEur: val / 10,
      priceNative: val / 10,
      currency: 'EUR',
      priceUpdatedAt: null,
      marketValueEur: val,
      unrealizedPnlEur: 0,
      unrealizedPnlPct: 0,
      realizedPnlEur: 0,
      isClosed: false,
    });

    const positions = [
      mkPos('iwda', 'iShares Core MSCI World (IWDA)', 'IWDA.AS', 'ETF', 3000),
      mkPos('eimi', 'iShares Core MSCI EM IMI', 'EIMI.MI', 'ETF', 500),
      mkPos('nvda', 'NVIDIA Corporation', 'NVDA', 'Azione', 400),
    ];

    const { assetTargets, missingMacroClasses } = distributeMacroTargetsToAssets(
      { Azionario: 80, 'Oro & ETC': 20 },
      positions,
    );
    expect(missingMacroClasses).toEqual([{ macroClass: 'Oro & ETC', targetPct: 20 }]);
    // Core ETF IWDA must get the largest weight, strictly more than single stock NVDA
    expect(assetTargets['iwda']).toBeGreaterThan(assetTargets['eimi']);
    expect(assetTargets['iwda']).toBeGreaterThan(assetTargets['nvda']);
    const sum = Object.values(assetTargets).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(100, 0);

    // With preserveMissingClassWeight=true, switching Prudente -> Bilanciato -> Dinamico
    // MUST change individual asset target % even when only Azionario is held!
    const prudAssets = distributeMacroTargetsToAssets(
      { Azionario: 40, 'Titoli di Stato & BTP': 40, Monetario: 20 },
      positions,
      { riskProfile: 'prudente', preserveMissingClassWeight: true },
    );
    const dinAssets = distributeMacroTargetsToAssets(
      { Azionario: 85, 'Titoli di Stato & BTP': 15 },
      positions,
      { riskProfile: 'dinamico', preserveMissingClassWeight: true },
    );
    expect(dinAssets.assetTargets['iwda']).toBeGreaterThan(prudAssets.assetTargets['iwda']);
    expect(dinAssets.assetTargets['nvda']).toBeGreaterThan(prudAssets.assetTargets['nvda']);
  });

  it('computes personalized financial health checks and profile-driven allocation', () => {
    const { pills } = computeFinancialHealthCheck({
      profile: DEFAULT_INVESTOR_PROFILE,
      avgMonthlyExpenses: 1000,
      avgMonthlyIncome: 2200,
      operationalLiquidity: 6500,
      totalLiquidity: 6500,
      pacMonthly: 600,
      activePositions: [],
      macroTargets: { Azionario: 60, 'Titoli di Stato & BTP': 40 },
    });
    expect(pills).toHaveLength(4);
    expect(pills.find((p) => p.id === 'emergency')?.status).toBe('ok');
    expect(pills.find((p) => p.id === 'pac_sustain')?.status).toBe('ok');

    // 1. Changing Risk Profile (prudente -> bilanciato -> dinamico) strictly increases Equity & preserves selection
    const baseCommon = {
      profile: {
        age: 25,
        incomeStability: 'fisso' as const,
        emergencyMonthsTarget: 6,
        maxDrawdownComfort: 20 as const,
        debtBurden: 'nessuno' as const,
        familyStatus: 'single' as const,
        housingStatus: 'renting' as const,
        hasPensionFund: false,
        experienceLevel: 'intermediate' as const,
      },
      scope: 'total',
      scopeLabel: 'Totale',
      horizonYears: 10,
      configuratorMode: 'advanced' as const,
      enabledDiversifiers: [] as ('gold' | 'reit' | 'crypto' | 'btp_focus')[],
      includeLiquidity: true,
      emergencyMonthsCovered: 7,
    };

    const resPrud = computeProfileDrivenAllocation({ ...baseCommon, riskProfile: 'prudente' });
    const resBil = computeProfileDrivenAllocation({ ...baseCommon, riskProfile: 'bilanciato' });
    const resDin = computeProfileDrivenAllocation({ ...baseCommon, riskProfile: 'dinamico' });
    expect(resPrud.recommendedRisk).toBe('prudente');
    expect(resBil.recommendedRisk).toBe('bilanciato');
    expect(resDin.recommendedRisk).toBe('dinamico');
    expect(resPrud.targets['Azionario']).toBeLessThan(resBil.targets['Azionario']);
    expect(resBil.targets['Azionario']).toBeLessThan(resDin.targets['Azionario']);

    // 2. Changing Income Stability (fisso -> misto -> variabile) MUST change allocation even at age 25 & -20% drawdown
    const incFisso = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, incomeStability: 'fisso' },
    });
    const incMisto = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, incomeStability: 'misto' },
    });
    const incVar = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, incomeStability: 'variabile' },
    });
    expect(incFisso.targets['Azionario']).toBeGreaterThan(incMisto.targets['Azionario']);
    expect(incMisto.targets['Azionario']).toBeGreaterThan(incVar.targets['Azionario']);
    expect(incVar.targets['Monetario'] + incVar.targets['Liquidità']).toBeGreaterThan(
      incFisso.targets['Monetario'] + incFisso.targets['Liquidità'],
    );

    // 3. Changing Debt Burden (nessuno -> gestibile -> alto) MUST change allocation even at age 25 & -20% drawdown
    const debtNone = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, debtBurden: 'nessuno' },
    });
    const debtMod = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, debtBurden: 'gestibile' },
    });
    const debtHigh = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, debtBurden: 'alto' },
    });
    expect(debtNone.targets['Azionario']).toBeGreaterThan(debtMod.targets['Azionario']);
    expect(debtMod.targets['Azionario']).toBeGreaterThan(debtHigh.targets['Azionario']);
    expect(debtHigh.targets['Monetario'] + debtHigh.targets['Liquidità']).toBeGreaterThan(
      debtNone.targets['Monetario'] + debtNone.targets['Liquidità'],
    );

    // 4. Family, Housing, Pension & Saving Rate adjustments + exact 100% sum
    const famDual = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, familyStatus: 'couple_dual', housingStatus: 'owner_free', hasPensionFund: true },
      realSavingRatePct: 45,
    });
    const famDep = computeProfileDrivenAllocation({
      ...baseCommon,
      riskProfile: 'bilanciato',
      profile: { ...baseCommon.profile, familyStatus: 'family_dependents', housingStatus: 'owner_mortgage', hasPensionFund: false },
      realSavingRatePct: 5,
    });
    expect(famDual.targets['Azionario']).toBeGreaterThan(famDep.targets['Azionario']);

    for (const r of [resPrud, resBil, resDin, incFisso, incMisto, incVar, debtNone, debtMod, debtHigh, famDual, famDep]) {
      const sum = Object.values(r.targets).reduce((a, b) => a + b, 0);
      expect(sum).toBe(100);
    }

    // 5. All 16 ALLOCATION_PRESETS sum to exactly 100% with or without liquidity
    expect(ALLOCATION_PRESETS.length).toBeGreaterThanOrEqual(16);
    for (const preset of ALLOCATION_PRESETS) {
      const sumRaw = Object.values(preset.targets).reduce((a, b) => a + b, 0);
      expect(sumRaw).toBe(100);
      const adaptedNoLiq = adaptPresetToScope(preset.targets, false);
      const sumNoLiq = Object.values(adaptedNoLiq).reduce((a, b) => a + b, 0);
      expect(sumNoLiq).toBe(100);
    }
  });
});

describe('computeXirr & computePortfolioPerformance', () => {
  it('computes exact 10% annualized XIRR over 1 year', () => {
    const rate = computeXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: 1100 },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(0.1, 3);
  });

  it('computes 2026 Modified Dietz and cashflow summary', () => {
    const txs: AssetTransaction[] = [
      {
        id: 't1',
        user_id: 'u1',
        asset_id: 'a1',
        tx_date: '2026-01-01',
        tx_type: 'BUY',
        tag: 'PAC',
        quantity: 10,
        unit_price_eur: 100,
        total_amount_eur: 1000,
        realized_pnl_eur: null,
        notes: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];
    const perf = computePortfolioPerformance({
      transactions: txs,
      currentMarketValueEur: 1120,
      snapshots: [],
      year: 2026,
      asOfDate: '2026-12-31',
    });
    expect(perf.yearInvestedEur).toBe(1000);
    expect(perf.yearModifiedDietz).not.toBeNull();
    expect(perf.yearModifiedDietz!).toBeCloseTo(0.12, 2);
  });
});

describe('computeRebalancePlan', () => {
  it('allocates new deposit exclusively to underweight assets without selling', () => {
    const plan = computeRebalancePlan(
      [
        { id: 'eq', label: 'Azionario', color: '#30D158', currentValueEur: 8000, targetPct: 60 },
        { id: 'gold', label: 'Oro', color: '#fbbf24', currentValueEur: 2000, targetPct: 40 },
      ],
      1000,
    );
    expect(plan[0].suggestedDepositEur).toBeCloseTo(0, 2);
    expect(plan[1].suggestedDepositEur).toBeCloseTo(1000, 2);
    expect(plan[1].projectedValueEur).toBeCloseTo(3000, 2);
  });

  it('adapts presets with liquidity to 100% when liquidity is excluded', () => {
    const permanent = ALLOCATION_PRESETS.find((p) => p.id === 'permanent')!;
    const adapted = adaptPresetToScope(permanent.targets, false);
    const sum = Object.values(adapted).reduce((a, b) => a + b, 0);
    expect(adapted['Liquidità']).toBe(0);
    expect(sum).toBe(100);
  });
});

describe('estimateGoalTimeline', () => {
  it('computes compounded ETA, detects compounding savings, reached, and stalled goals', () => {
    const reached = estimateGoalTimeline({
      currentEur: 110000,
      targetEur: 100000,
      monthlyContributionEur: 1000,
      expectedAnnualReturnPct: 5,
    });
    expect(reached.status).toBe('reached');
    expect(reached.monthsWithReturn).toBe(0);

    const achievable = estimateGoalTimeline({
      currentEur: 20000,
      targetEur: 100000,
      monthlyContributionEur: 1000,
      expectedAnnualReturnPct: 6,
      nowDate: new Date(2026, 11, 1),
    });
    expect(achievable.status).toBe('achievable');
    expect(achievable.monthsLinearNoReturn).toBe(80);
    expect(achievable.monthsWithReturn!).toBeLessThan(80);
    expect(achievable.monthsSavedByCompounding).toBeGreaterThan(0);
    expect(achievable.estimatedDateLabel).toBeTruthy();

    const stalled = estimateGoalTimeline({
      currentEur: 10000,
      targetEur: 100000,
      monthlyContributionEur: 0,
      expectedAnnualReturnPct: 0,
    });
    expect(stalled.status).toBe('stalled');
  });
});
