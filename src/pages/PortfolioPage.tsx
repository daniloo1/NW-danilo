import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Compass,
  Landmark,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { lookupYahooTicker, supabase } from '../lib/supabase';
import { calculateSellPreview, formatEur, formatPct, formatQty, SUPPORTED_YEARS } from '../lib/financeMath';
import { LiquidSelect } from '../components/LiquidSelect';
import { EurAmount } from '../components/EurAmount';
import type { AssetBucket, BankBucket, ComputedPosition } from '../types/finance';

export function PortfolioPage() {
  const {
    userId,
    selectedYear,
    assetGoals,
    assets,
    activePositions,
    closedPositions,
    assetTransactions,
    bankAccounts,
    pacPlans,
    totalInvestmentsValue,
    totalInvestmentsCost,
    totalPortfolioPnl,
    totalRealizedPnl,
    totalLiquidity,
    reloadAll,
    toggleAssetFavorite,
  } = useFinance();
  const { toast, confirmDialog } = useFeedback();

  const [tab, setTab] = useState<'active' | 'closed' | 'log' | 'liquidity'>('active');
  const [logFilterYear, setLogFilterYear] = useState<string>(() => String(selectedYear));
  const [logFilterMonth, setLogFilterMonth] = useState<string>('ALL');

  useEffect(() => {
    setLogFilterYear(String(selectedYear));
  }, [selectedYear]);

  // Add New Asset Modal
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [newTicker, setNewTicker] = useState('');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('ETF');
  const [newCurrency, setNewCurrency] = useState('EUR');
  const [newBucket, setNewBucket] = useState<AssetBucket>('long_term');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupPreview, setLookupPreview] = useState<{
    ticker: string;
    name: string;
    currency: string;
    priceNative: number;
    priceEur: number;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Buy Modal
  const [buyAssetId, setBuyAssetId] = useState<string | null>(null);
  const [buyDate, setBuyDate] = useState(new Date().toISOString().slice(0, 10));
  const [buyTag, setBuyTag] = useState('PAC');
  const [buyQty, setBuyQty] = useState('');
  const [buyUnitPrice, setBuyUnitPrice] = useState('');
  const [buyNotes, setBuyNotes] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // Sell Modal
  const [sellPos, setSellPos] = useState<ComputedPosition | null>(null);
  const [sellDate, setSellDate] = useState(new Date().toISOString().slice(0, 10));
  const [sellQty, setSellQty] = useState('');
  const [sellUnitPrice, setSellUnitPrice] = useState('');
  const [sellManualPnl, setSellManualPnl] = useState('');
  const [sellNotes, setSellNotes] = useState('');

  // Manual Realized P&L Editor (for Closed positions & individual SELL transactions)
  const [editingPnl, setEditingPnl] = useState<{
    mode: 'tx' | 'closed_asset';
    txId?: string;
    assetId: string;
    assetName: string;
    txDate?: string;
    currentPnl: number;
    inputValue: string;
  } | null>(null);
  const [savingPnl, setSavingPnl] = useState(false);

  // Bank Account Manual Edit/Add
  const [bankEdits, setBankEdits] = useState<Record<string, { balance: string; note: string }>>({});
  const [activeBankId, setActiveBankId] = useState<string | null>(null);
  const [bankToast, setBankToast] = useState<string | null>(null);
  const bankCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [newBankName, setNewBankName] = useState('');
  const [newBankBal, setNewBankBal] = useState('');
  const [newBankNote, setNewBankNote] = useState('');

  useEffect(() => {
    if (!activeBankId) return;
    const onPointerDown = (e: MouseEvent) => {
      const cardEl = bankCardRefs.current[activeBankId];
      if (cardEl && !cardEl.contains(e.target as Node)) {
        setBankEdits((prev) => {
          const next = { ...prev };
          delete next[activeBankId];
          return next;
        });
        setActiveBankId(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [activeBankId]);

  // PAC Plan Add & Inline Edit
  const [pacAssetId, setPacAssetId] = useState('');
  const [pacAmount, setPacAmount] = useState('');
  const [pacDay, setPacDay] = useState('23');
  const [pacBroker, setPacBroker] = useState('');
  const [editingPac, setEditingPac] = useState<{
    id: string;
    assetId: string;
    amount: string;
    day: string;
    broker: string;
  } | null>(null);

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const goalOptions = useMemo(
    () =>
      assetGoals.length > 0
        ? assetGoals.map((g) => ({ value: g.slug, label: g.label, color: g.color }))
        : [
            { value: 'long_term', label: 'Long-Term', color: '#10b981' },
            { value: 'house', label: 'Fondo Casa', color: '#0ea5e9' },
          ],
    [assetGoals],
  );
  const bankGoalOptions = useMemo(
    () => [
      { value: 'liquidity', label: 'Liquidità Operativa', color: '#a1a1aa' },
      ...goalOptions,
    ],
    [goalOptions],
  );

  const logYears = useMemo(() => {
    const yrs = new Set<string>(SUPPORTED_YEARS.map(String));
    for (const tx of assetTransactions) {
      const y = tx.tx_date.slice(0, 4);
      if (y) yrs.add(y);
    }
    return Array.from(yrs).sort().reverse();
  }, [assetTransactions]);

  const filteredLogTransactions = useMemo(
    () =>
      assetTransactions.filter((tx) => {
        if (logFilterYear !== 'ALL' && !tx.tx_date.startsWith(`${logFilterYear}-`)) return false;
        if (logFilterMonth !== 'ALL' && tx.tx_date.slice(5, 7) !== logFilterMonth) return false;
        return true;
      }),
    [assetTransactions, logFilterYear, logFilterMonth],
  );

  const buyModalAssetOptions = useMemo(() => {
    const owned = activePositions.map((p) => ({
      value: p.asset.id,
      label: p.asset.name,
    }));
    if (buyAssetId && !owned.some((o) => o.value === buyAssetId)) {
      const target = assetMap.get(buyAssetId);
      if (target) {
        return [{ value: target.id, label: target.name }, ...owned];
      }
    }
    return owned;
  }, [activePositions, buyAssetId, assetMap]);

  const handleLookup = async () => {
    if (!newTicker.trim()) return;
    setLookupLoading(true);
    setLookupError(null);
    setLookupPreview(null);
    try {
      const res = await lookupYahooTicker(newTicker.trim());
      setLookupPreview(res);
      if (!newName.trim()) setNewName(res.name);
      setNewCurrency(res.currency);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Ticker non trovato');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newName.trim() || !newTicker.trim()) return;
    const { data: created, error } = await supabase
      .from('assets')
      .insert({
        user_id: userId,
        name: newName.trim(),
        ticker_yahoo: newTicker.trim().toUpperCase(),
        asset_type: newType,
        quote_currency: newCurrency,
        bucket: newBucket === 'house' ? 'house' : 'long_term',
        goal_tag: newBucket,
        status: 'active',
      })
      .select()
      .single();
    if (error) {
      toast({ message: error.message, type: 'error' });
      return;
    }
    if (lookupPreview && created) {
      await supabase.from('asset_prices').upsert({
        asset_id: created.id,
        user_id: userId,
        price_native: lookupPreview.priceNative,
        currency: lookupPreview.currency,
        price_eur: lookupPreview.priceEur,
        fx_rate_to_eur: 1,
        updated_at: new Date().toISOString(),
      });
    }
    setShowAddAsset(false);
    setNewTicker('');
    setNewName('');
    setLookupPreview(null);
    await reloadAll();
    if (created) {
      openBuyModal(created.id, lookupPreview?.priceEur);
    }
  };

  const openBuyModal = (assetId: string, suggestedPrice?: number) => {
    setBuyAssetId(assetId);
    const pos = activePositions.find((p) => p.asset.id === assetId);
    setBuyUnitPrice(
      suggestedPrice
        ? String(suggestedPrice)
        : pos
        ? String(pos.livePriceEur)
        : '',
    );
    setBuyQty('');
    setBuyNotes('');
  };

  const handleConfirmBuy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !buyAssetId) return;
    const q = parseFloat(buyQty.replace(',', '.'));
    const u = parseFloat(buyUnitPrice.replace(',', '.'));
    if (!(q > 0) || !(u >= 0)) return;
    setSavingTx(true);
    try {
      const { error } = await supabase.from('asset_transactions').insert({
        user_id: userId,
        asset_id: buyAssetId,
        tx_date: buyDate,
        tx_type: 'BUY',
        tag: buyTag,
        quantity: q,
        unit_price_eur: u,
        total_amount_eur: Number((q * u).toFixed(4)),
        notes: buyNotes.trim() || null,
      });
      if (error) throw error;
      // Ensure asset status is active
      await supabase.from('assets').update({ status: 'active' }).eq('id', buyAssetId);
      setBuyAssetId(null);
      await reloadAll();
    } finally {
      setSavingTx(false);
    }
  };

  const openSellModal = (pos: ComputedPosition) => {
    setSellPos(pos);
    setSellQty(String(pos.quantity));
    setSellUnitPrice(String(pos.livePriceEur));
    setSellManualPnl('');
    setSellNotes('');
  };

  const sellPreview = useMemo(() => {
    if (!sellPos) return null;
    const q = parseFloat(sellQty.replace(',', '.')) || 0;
    const p = parseFloat(sellUnitPrice.replace(',', '.')) || 0;
    return calculateSellPreview(sellPos.quantity, sellPos.avgCostEur, q, p);
  }, [sellPos, sellQty, sellUnitPrice]);

  const handleConfirmSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !sellPos || !sellPreview || sellPreview.validSellQty <= 0) return;
    setSavingTx(true);
    try {
      const unitP = parseFloat(sellUnitPrice.replace(',', '.')) || 0;
      const parsedManual =
        sellManualPnl.trim() !== ''
          ? parseFloat(sellManualPnl.replace(',', '.'))
          : NaN;
      const finalRealizedPnl = Number.isFinite(parsedManual)
        ? parsedManual
        : sellPreview.realizedPnlEur;

      const { error } = await supabase.from('asset_transactions').insert({
        user_id: userId,
        asset_id: sellPos.asset.id,
        tx_date: sellDate,
        tx_type: 'SELL',
        tag: sellPreview.isFullExit ? 'Full Exit' : 'Partial Sell',
        quantity: sellPreview.validSellQty,
        unit_price_eur: unitP,
        total_amount_eur: Number(sellPreview.proceedsEur.toFixed(4)),
        realized_pnl_eur: Number(finalRealizedPnl.toFixed(4)),
        notes: sellNotes.trim() || null,
      });
      if (error) throw error;

      if (sellPreview.isFullExit) {
        await supabase.from('assets').update({ status: 'closed' }).eq('id', sellPos.asset.id);
      }
      setSellPos(null);
      await reloadAll();
      toast({ message: `Vendita registrata (P&L: ${finalRealizedPnl >= 0 ? '+' : ''}${formatEur(finalRealizedPnl)})`, type: 'success' });
    } finally {
      setSavingTx(false);
    }
  };

  const handleSaveEditedPnl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPnl || !userId) return;
    const parsed = parseFloat(editingPnl.inputValue.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      toast({ message: 'Inserisci un numero valido (es. 125.50 o -45.20)', type: 'error' });
      return;
    }
    setSavingPnl(true);
    try {
      if (editingPnl.mode === 'tx' && editingPnl.txId) {
        const { error } = await supabase
          .from('asset_transactions')
          .update({ realized_pnl_eur: Number(parsed.toFixed(4)) })
          .eq('id', editingPnl.txId);
        if (error) throw error;
      } else {
        // Closed asset: adjust the latest SELL transaction so the total realized P&L equals the exact entered value
        const assetSells = assetTransactions
          .filter((t) => t.asset_id === editingPnl.assetId && t.tx_type === 'SELL')
          .sort((a, b) => b.tx_date.localeCompare(a.tx_date));
        if (assetSells.length > 0) {
          const latestSell = assetSells[0];
          const otherSellsPnl = assetSells
            .slice(1)
            .reduce((acc, t) => acc + Number(t.realized_pnl_eur ?? 0), 0);
          const nextLatestPnl = parsed - otherSellsPnl;
          const { error } = await supabase
            .from('asset_transactions')
            .update({ realized_pnl_eur: Number(nextLatestPnl.toFixed(4)) })
            .eq('id', latestSell.id);
          if (error) throw error;
        } else {
          // Edge case: closed asset without SELL row -> create a 0-qty adjustment SELL row
          const { error } = await supabase.from('asset_transactions').insert({
            user_id: userId,
            asset_id: editingPnl.assetId,
            tx_date: new Date().toISOString().slice(0, 10),
            tx_type: 'SELL',
            tag: 'Rettifica Fiscale',
            quantity: 0,
            unit_price_eur: 0,
            total_amount_eur: 0,
            realized_pnl_eur: Number(parsed.toFixed(4)),
            notes: 'Plus/minusvalenza inserita manualmente',
          });
          if (error) throw error;
        }
      }
      setEditingPnl(null);
      await reloadAll();
      toast({
        message: `Plus/minusvalenza aggiornata a ${parsed >= 0 ? '+' : ''}${formatEur(parsed)}`,
        type: 'success',
      });
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Errore salvataggio P&L',
        type: 'error',
      });
    } finally {
      setSavingPnl(false);
    }
  };

  // Italian Fiscal Backpack (Zainetto Fiscale): realized gains & losses grouped by year with +4yr carryforward expiry
  const fiscalSummaryByYear = useMemo(() => {
    const map = new Map<string, { year: string; gains: number; losses: number; net: number; count: number }>();
    for (const tx of assetTransactions) {
      if (tx.tx_type !== 'SELL' || tx.realized_pnl_eur === null || tx.realized_pnl_eur === undefined) continue;
      const yr = tx.tx_date.slice(0, 4) || 'N/D';
      const val = Number(tx.realized_pnl_eur);
      const cur = map.get(yr) ?? { year: yr, gains: 0, losses: 0, net: 0, count: 0 };
      if (val >= 0) cur.gains += val;
      else cur.losses += val;
      cur.net += val;
      cur.count += 1;
      map.set(yr, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
  }, [assetTransactions]);

  const handleDeleteTx = async (txId: string, assetId: string) => {
    const targetTx = assetTransactions.find((t) => t.id === txId);
    const ok = await confirmDialog({
      title: 'Elimina movimento',
      message: 'Vuoi eliminare questo movimento dal registro del portafoglio?',
      confirmLabel: 'Elimina',
      destructive: true,
    });
    if (!ok) return;
    await supabase.from('asset_transactions').delete().eq('id', txId);
    // Re-evaluate whether asset still has positive quantity after deletion
    const remaining = assetTransactions.filter((t) => t.id !== txId && t.asset_id === assetId);
    const netQty = remaining.reduce(
      (acc, t) => acc + (t.tx_type === 'BUY' ? Number(t.quantity) : -Number(t.quantity)),
      0,
    );
    await supabase
      .from('assets')
      .update({ status: netQty > 1e-8 ? 'active' : 'closed' })
      .eq('id', assetId);
    await reloadAll();

    if (targetTx && userId) {
      toast({
        message: 'Movimento eliminato dal registro',
        type: 'info',
        onUndo: async () => {
          await supabase.from('asset_transactions').insert({
            user_id: userId,
            asset_id: targetTx.asset_id,
            tx_date: targetTx.tx_date,
            tx_type: targetTx.tx_type,
            tag: targetTx.tag,
            quantity: targetTx.quantity,
            unit_price_eur: targetTx.unit_price_eur,
            total_amount_eur: targetTx.total_amount_eur,
            realized_pnl_eur: targetTx.realized_pnl_eur,
            notes: targetTx.notes,
          });
          await supabase.from('assets').update({ status: 'active' }).eq('id', targetTx.asset_id);
          await reloadAll();
        },
      });
    }
  };

  const handleToggleAssetBucket = async (assetId: string, nextBucket: AssetBucket) => {
    await supabase
      .from('assets')
      .update({
        goal_tag: nextBucket,
        bucket: nextBucket === 'house' ? 'house' : 'long_term',
      })
      .eq('id', assetId);
    await reloadAll();
  };

  const handleToggleBankBucket = async (bankId: string, nextBucket: BankBucket) => {
    await supabase
      .from('bank_accounts')
      .update({
        goal_tag: nextBucket,
        bucket: nextBucket === 'house' ? 'house' : 'liquidity',
      })
      .eq('id', bankId);
    await reloadAll();
  };

  const handleUpdatePac = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPac) return;
    const amt = parseFloat(editingPac.amount.replace(',', '.'));
    if (!(amt > 0)) return;
    await supabase
      .from('pac_plans')
      .update({
        asset_id: editingPac.assetId,
        monthly_amount_eur: amt,
        execution_day: Math.min(31, Math.max(1, Number(editingPac.day) || 23)),
        broker_note: editingPac.broker.trim() || null,
      })
      .eq('id', editingPac.id);
    setEditingPac(null);
    await reloadAll();
  };

  const handleSaveBank = async (bankId: string) => {
    const edit = bankEdits[bankId];
    if (!edit) return;
    const bal = parseFloat(edit.balance.replace(',', '.'));
    if (isNaN(bal)) return;
    const bankName = bankAccounts.find((b) => b.id === bankId)?.name ?? 'Conto';
    await supabase
      .from('bank_accounts')
      .update({
        current_balance: bal,
        note: edit.note.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', bankId);
    setBankEdits((prev) => {
      const next = { ...prev };
      delete next[bankId];
      return next;
    });
    setActiveBankId(null);
    setBankToast(`Saldo di ${bankName} salvato (${formatEur(bal)})`);
    setTimeout(() => setBankToast(null), 3500);
    await reloadAll();
  };

  const handleAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newBankName.trim()) return;
    const bal = parseFloat(newBankBal.replace(',', '.')) || 0;
    await supabase.from('bank_accounts').insert({
      user_id: userId,
      name: newBankName.trim(),
      current_balance: bal,
      note: newBankNote.trim() || null,
      sort_order: bankAccounts.length,
    });
    setNewBankName('');
    setNewBankBal('');
    setNewBankNote('');
    await reloadAll();
  };

  const handleAddPac = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !pacAssetId || !pacAmount) return;
    await supabase.from('pac_plans').upsert(
      {
        user_id: userId,
        asset_id: pacAssetId,
        monthly_amount_eur: parseFloat(pacAmount.replace(',', '.')),
        execution_day: Number(pacDay) || 23,
        broker_note: pacBroker.trim() || null,
        is_active: true,
      },
      { onConflict: 'user_id,asset_id' },
    );
    setPacAmount('');
    setPacBroker('');
    await reloadAll();
  };

  return (
    <div className="space-y-6">
      <div className="lg-page-header">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Portafoglio &amp; PAC</h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Gestione scalabile degli asset: aggiungi nuovi strumenti, registra acquisti o vendi parzialmente/totalmente
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddAsset(true)}
            className="lg-btn lg-btn-primary h-9 px-3.5 text-xs sm:text-[13px]"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuovo Asset
          </button>
          {activePositions.length > 0 && (
            <button
              type="button"
              onClick={() => openBuyModal(activePositions[0].asset.id)}
              className="lg-btn lg-btn-secondary h-9 px-3.5 text-xs sm:text-[13px]"
            >
              <ArrowUpCircle className="h-3.5 w-3.5 text-[#30D158]" />
              Registra Acquisto
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="lg-card p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">Valore Investimenti Live</div>
          <div className="mt-1.5">
            <EurAmount value={totalInvestmentsValue} className="text-lg sm:text-xl font-bold text-white" />
          </div>
        </div>
        <div className="lg-card p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">Costo di Carico Residuo</div>
          <div className="mt-1.5">
            <EurAmount value={totalInvestmentsCost} className="text-lg sm:text-xl font-bold text-zinc-200" />
          </div>
        </div>
        <div className="lg-card p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">P&amp;L Aperto (Non Realizzato)</div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-1.5">
            <EurAmount
              value={totalPortfolioPnl}
              showSign
              className={`text-lg sm:text-xl font-bold ${
                totalPortfolioPnl >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
              }`}
              decimalClassName="text-[0.68em] opacity-80 font-medium"
            />
            <span
              className={`text-xs font-semibold lg-num ${
                totalPortfolioPnl >= 0 ? 'text-[#30D158]/90' : 'text-[#FF453A]/90'
              }`}
            >
              ({formatPct(totalInvestmentsCost > 0 ? totalPortfolioPnl / totalInvestmentsCost : 0)})
            </span>
          </div>
        </div>
        <div className="lg-card p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">P&amp;L Realizzato (Vendite)</div>
          <div className="mt-1.5">
            <EurAmount
              value={totalRealizedPnl}
              showSign
              className={`text-lg sm:text-xl font-bold ${
                totalRealizedPnl >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
              }`}
              decimalClassName="text-[0.68em] opacity-80 font-medium"
            />
          </div>
        </div>
      </div>

      {/* Sub-navigation tabs — Apple Liquid Glass Opaque */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="lg-segmented w-full sm:w-fit">
          {[
            { id: 'active', label: `Attive (${activePositions.length})` },
            { id: 'closed', label: `Chiuse (${closedPositions.length})` },
            { id: 'log', label: `Movimenti (${assetTransactions.length})` },
            { id: 'liquidity', label: 'Liquidità & PAC' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`lg-segmented-btn ${tab === t.id ? 'lg-segmented-btn-active' : ''}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Link
          to="/strategia"
          className="lg-btn lg-btn-secondary h-9 px-3.5 text-xs shrink-0 justify-center"
        >
          <Compass className="h-3.5 w-3.5 text-[#30D158]" />
          Strategia &amp; Simulatore PAC
        </Link>
      </div>

      {tab === 'active' && (
        <div className="space-y-3">
          {/* Mobile Card View */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {activePositions.map((pos) => {
              const goalSlug = pos.asset.goal_tag ?? pos.asset.bucket ?? 'long_term';
              return (
                <div
                  key={pos.asset.id}
                  className="lg-card p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleAssetFavorite(pos.asset.id, !pos.asset.is_favorite)}
                        className="mt-0.5 shrink-0 cursor-pointer"
                        title={pos.asset.is_favorite ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            pos.asset.is_favorite
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-zinc-600'
                          }`}
                        />
                      </button>
                      <div className="min-w-0">
                        <div className="font-semibold text-white text-sm truncate">{pos.asset.name}</div>
                        <div className="text-[11px] text-zinc-400 lg-num">
                          {pos.asset.ticker_yahoo} • {formatQty(pos.quantity)} quote
                        </div>
                      </div>
                    </div>
                    <LiquidSelect
                      value={goalSlug}
                      onChange={(val) => handleToggleAssetBucket(pos.asset.id, val)}
                      options={goalOptions}
                      size="xs"
                      alignMenu="right"
                      className="w-32 shrink-0"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-zinc-500 text-[10px]">Valore Live</div>
                      <div className="lg-num privacy-blur font-semibold text-white">
                        {formatEur(pos.marketValueEur)}
                      </div>
                    </div>
                    <div>
                      <div className="text-zinc-500 text-[10px]">PMC / Live</div>
                      <div className="lg-num privacy-blur text-zinc-300">
                        {formatEur(pos.avgCostEur, 0)} / {formatEur(pos.livePriceEur, 0)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-zinc-500 text-[10px]">P&amp;L</div>
                      <div
                        className={`lg-num font-semibold ${
                          pos.unrealizedPnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                        }`}
                      >
                        <span className="privacy-blur">
                          {pos.unrealizedPnlEur >= 0 ? '+' : ''}
                          {formatEur(pos.unrealizedPnlEur)}
                        </span>{' '}
                        ({formatPct(pos.unrealizedPnlPct)})
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openBuyModal(pos.asset.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#30D158]/15 border border-[#30D158]/30 py-2 text-xs font-medium text-[#30D158] cursor-pointer"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      Compra
                    </button>
                    <button
                      type="button"
                      onClick={() => openSellModal(pos)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[#FF453A]/15 border border-[#FF453A]/30 py-2 text-xs font-medium text-[#FF453A] cursor-pointer"
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5" />
                      Vendi
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block lg-card p-5 overflow-visible">
            <div className="overflow-x-auto">
              <table className="lg-table text-xs sm:text-sm">
                <thead>
                  <tr>
                    <th className="pb-3 pr-3 min-w-[190px]">Strumento</th>
                    <th className="pb-3 px-2.5 whitespace-nowrap">Obiettivo</th>
                    <th className="pb-3 px-2.5 whitespace-nowrap">Ticker</th>
                    <th className="pb-3 px-2.5 text-right whitespace-nowrap">Quote</th>
                    <th className="pb-3 px-2.5 text-right whitespace-nowrap">PMC (€)</th>
                    <th className="pb-3 px-2.5 text-right whitespace-nowrap">Prezzo Live</th>
                    <th className="pb-3 px-2.5 text-right whitespace-nowrap">Carico (€)</th>
                    <th className="pb-3 px-2.5 text-right whitespace-nowrap">Valore Live</th>
                    <th className="pb-3 px-2.5 text-right whitespace-nowrap">P&amp;L</th>
                    <th className="pb-3 pl-2.5 text-right whitespace-nowrap">Azioni</th>
                  </tr>
                </thead>
                <tbody>
                  {activePositions.map((pos) => {
                    const goalSlug = pos.asset.goal_tag ?? pos.asset.bucket ?? 'long_term';
                    return (
                      <tr key={pos.asset.id}>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                toggleAssetFavorite(pos.asset.id, !pos.asset.is_favorite)
                              }
                              title={
                                pos.asset.is_favorite
                                  ? 'Rimuovi dai preferiti'
                                  : 'Aggiungi ai preferiti'
                              }
                              className="shrink-0 cursor-pointer transition hover:scale-110"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  pos.asset.is_favorite
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-zinc-600 hover:text-amber-300'
                                }`}
                              />
                            </button>
                            <div>
                              <div className="font-semibold text-white">{pos.asset.name}</div>
                              <div className="text-[11px] text-zinc-400">{pos.asset.asset_type}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap">
                          <LiquidSelect
                            value={goalSlug}
                            onChange={(val) => handleToggleAssetBucket(pos.asset.id, val)}
                            options={goalOptions}
                            size="xs"
                            className="w-36"
                          />
                        </td>
                        <td className="py-3 px-2.5 font-mono text-xs text-zinc-400 whitespace-nowrap">
                          {pos.asset.ticker_yahoo}
                        </td>
                    <td className="py-3 px-2.5 text-right lg-num text-zinc-200 whitespace-nowrap">
                      {formatQty(pos.quantity)}
                    </td>
                    <td className="py-3 px-2.5 text-right lg-num privacy-blur text-zinc-300 whitespace-nowrap">
                      {formatEur(pos.avgCostEur)}
                    </td>
                    <td className="py-3 px-2.5 text-right lg-num text-white whitespace-nowrap">
                      <div className="privacy-blur">{formatEur(pos.livePriceEur)}</div>
                      {pos.currency !== 'EUR' && (
                        <div className="text-[10px] text-zinc-500 privacy-blur">
                          {pos.priceNative.toFixed(2)} {pos.currency}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2.5 text-right lg-num privacy-blur text-zinc-400 whitespace-nowrap">
                      {formatEur(pos.costBasisEur)}
                    </td>
                    <td className="py-3 px-2.5 text-right lg-num privacy-blur font-semibold text-white whitespace-nowrap">
                      {formatEur(pos.marketValueEur)}
                    </td>
                    <td
                      className={`py-3 px-2.5 text-right lg-num whitespace-nowrap ${
                        pos.unrealizedPnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      <div className="privacy-blur">
                        {pos.unrealizedPnlEur >= 0 ? '+' : ''}
                        {formatEur(pos.unrealizedPnlEur)}
                      </div>
                      <div className="text-[11px]">{formatPct(pos.unrealizedPnlPct)}</div>
                    </td>
                    <td className="py-3 pl-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openBuyModal(pos.asset.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#30D158]/15 hover:bg-[#30D158]/25 border border-[#30D158]/30 px-2.5 py-1 text-xs font-medium text-[#30D158] cursor-pointer"
                        >
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                          Compra
                        </button>
                        <button
                          type="button"
                          onClick={() => openSellModal(pos)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FF453A]/15 hover:bg-[#FF453A]/25 border border-[#FF453A]/30 px-2.5 py-1 text-xs font-medium text-[#FF453A] cursor-pointer"
                        >
                          <ArrowDownCircle className="h-3.5 w-3.5" />
                          Vendi
                        </button>
                      </div>
                    </td>
                  </tr>
                    );
                  })}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'closed' && (
        <div className="lg-card p-5 overflow-x-auto">
          {closedPositions.length === 0 ? (
            <div className="text-center py-10 text-sm text-zinc-400">
              Nessuna posizione chiusa al momento. Quando vendi il 100% di un asset, apparirà qui con il totale del P&amp;L realizzato.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Zainetto Fiscale Italia (Plusvalenze / Minusvalenze per Anno) */}
              {fiscalSummaryByYear.length > 0 && (
                <div className="lg-card-nested p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Zainetto Fiscale (Plusvalenze &amp; Minusvalenze Realizzate)
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        In Italia le minusvalenze sono compensabili entro 4 anni solari successivi (con Azioni, ETC, BTP, Certificati)
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold lg-num privacy-blur px-2.5 py-1 rounded-xl border ${
                        totalRealizedPnl >= 0
                          ? 'bg-[#30D158]/12 border-[#30D158]/30 text-[#30D158]'
                          : 'bg-[#FF453A]/12 border-[#FF453A]/30 text-[#FF453A]'
                      }`}
                    >
                      Saldo totale: {totalRealizedPnl >= 0 ? '+' : ''}
                      {formatEur(totalRealizedPnl)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {fiscalSummaryByYear.map((yr) => {
                      const numYear = parseInt(yr.year, 10);
                      const expiryYear = Number.isFinite(numYear) ? numYear + 4 : null;
                      return (
                        <div
                          key={yr.year}
                          className="rounded-xl bg-black/30 border border-white/[0.07] p-3 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">Anno {yr.year}</span>
                            <span
                              className={`font-bold lg-num privacy-blur ${
                                yr.net >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                              }`}
                            >
                              {yr.net >= 0 ? '+' : ''}
                              {formatEur(yr.net)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-zinc-400 lg-num privacy-blur">
                            <span>Plus: +{formatEur(yr.gains)}</span>
                            <span>Minus: {formatEur(yr.losses)}</span>
                          </div>
                          {yr.losses < 0 && expiryYear && (
                            <div className="text-[10px] text-amber-300/90 pt-0.5">
                              Scadenza recupero minus: 31/12/{expiryYear}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="lg-table text-sm">
                  <thead>
                    <tr>
                      <th className="pb-2.5">Strumento</th>
                      <th className="pb-2.5">Ticker</th>
                      <th className="pb-2.5 text-right">Plusvalenza / Minusvalenza Realizzata</th>
                      <th className="pb-2.5 text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {closedPositions.map((pos) => (
                      <tr key={pos.asset.id}>
                        <td className="py-3 font-medium text-white">{pos.asset.name}</td>
                        <td className="py-3 font-mono text-xs text-zinc-400">{pos.asset.ticker_yahoo}</td>
                        <td
                          className={`py-3 text-right lg-num privacy-blur font-semibold ${
                            pos.realizedPnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                          }`}
                        >
                          {pos.realizedPnlEur >= 0 ? '+' : ''}
                          {formatEur(pos.realizedPnlEur)}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPnl({
                                  mode: 'closed_asset',
                                  assetId: pos.asset.id,
                                  assetName: pos.asset.name,
                                  currentPnl: pos.realizedPnlEur,
                                  inputValue: String(Number(pos.realizedPnlEur.toFixed(2))),
                                })
                              }
                              className="lg-btn lg-btn-secondary h-8 px-2.5 text-xs"
                              title="Inserisci o correggi manualmente la plusvalenza/minusvalenza fiscale"
                            >
                              <Pencil className="h-3 w-3" />
                              Modifica P&amp;L
                            </button>
                            <button
                              type="button"
                              onClick={() => openBuyModal(pos.asset.id)}
                              className="lg-btn lg-btn-secondary h-8 px-3 text-xs"
                            >
                              Riacquista
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'log' && (
        <div className="space-y-3">
          {/* Month / Year Filter Bar */}
          <div className="lg-card p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <LiquidSelect
                value={logFilterYear}
                onChange={setLogFilterYear}
                size="xs"
                className="w-36"
                options={[
                  { value: 'ALL', label: 'Tutti gli anni' },
                  ...logYears.map((y) => ({ value: y, label: y })),
                ]}
              />
              <LiquidSelect
                value={logFilterMonth}
                onChange={setLogFilterMonth}
                size="xs"
                className="w-36"
                options={[
                  { value: 'ALL', label: 'Tutti i mesi' },
                  { value: '01', label: 'Gennaio' },
                  { value: '02', label: 'Febbraio' },
                  { value: '03', label: 'Marzo' },
                  { value: '04', label: 'Aprile' },
                  { value: '05', label: 'Maggio' },
                  { value: '06', label: 'Giugno' },
                  { value: '07', label: 'Luglio' },
                  { value: '08', label: 'Agosto' },
                  { value: '09', label: 'Settembre' },
                  { value: '10', label: 'Ottobre' },
                  { value: '11', label: 'Novembre' },
                  { value: '12', label: 'Dicembre' },
                ]}
              />
              {(logFilterYear !== 'ALL' || logFilterMonth !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setLogFilterYear('ALL');
                    setLogFilterMonth('ALL');
                  }}
                  className="lg-chip-btn !py-1.5 !px-3"
                >
                  Ripristina
                </button>
              )}
            </div>
            <div className="text-xs text-zinc-400">
              <strong className="text-white lg-num">{filteredLogTransactions.length}</strong> movimenti
            </div>
          </div>

          {filteredLogTransactions.length === 0 ? (
            <div className="lg-card p-10 text-center text-sm text-zinc-400">
              Nessun movimento trovato per il periodo selezionato.
            </div>
          ) : (
            <>
              {/* Mobile Apple Wallet Card View for Movimenti */}
              <div className="grid grid-cols-1 gap-2.5 md:hidden">
                {filteredLogTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="lg-card p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              tx.tx_type === 'BUY'
                                ? 'bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30'
                                : 'bg-[#FF453A]/15 text-[#FF453A] border border-[#FF453A]/30'
                            }`}
                          >
                            {tx.tx_type}
                          </span>
                          <span className="font-semibold text-white text-sm truncate">
                            {assetMap.get(tx.asset_id)?.name ?? '—'}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 flex items-center gap-1.5">
                          <span className="lg-num">{tx.tx_date}</span>
                          {tx.tag && (
                            <>
                              <span>•</span>
                              <span className="text-zinc-300">{tx.tag}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-start gap-2 shrink-0">
                        <div className="text-right">
                          <div className="lg-num privacy-blur font-bold text-white text-sm">
                            {formatEur(tx.total_amount_eur)}
                          </div>
                          <div className="text-[10px] text-zinc-400 lg-num privacy-blur">
                            {formatQty(tx.quantity)} × {formatEur(tx.unit_price_eur)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteTx(tx.id, tx.asset_id)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-[#FF453A] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {tx.tx_type === 'SELL' && (
                      <div className="pt-1.5 border-t border-white/5 flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">P&amp;L Realizzato</span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`lg-num privacy-blur font-semibold ${
                              (tx.realized_pnl_eur ?? 0) >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                            }`}
                          >
                            {tx.realized_pnl_eur !== null
                              ? `${tx.realized_pnl_eur >= 0 ? '+' : ''}${formatEur(tx.realized_pnl_eur)}`
                              : 'N/D'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingPnl({
                                mode: 'tx',
                                txId: tx.id,
                                assetId: tx.asset_id,
                                assetName: assetMap.get(tx.asset_id)?.name ?? 'Asset',
                                txDate: tx.tx_date,
                                currentPnl: Number(tx.realized_pnl_eur ?? 0),
                                inputValue:
                                  tx.realized_pnl_eur !== null
                                    ? String(Number(tx.realized_pnl_eur.toFixed(2)))
                                    : '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/10 text-[10px] cursor-pointer"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            Modifica
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block lg-card p-5 overflow-x-auto">
                <table className="lg-table text-xs sm:text-sm">
                  <thead>
                    <tr>
                      <th className="pb-2.5">Data</th>
                      <th className="pb-2.5">Tipo</th>
                      <th className="pb-2.5">Asset</th>
                      <th className="pb-2.5">Tag</th>
                      <th className="pb-2.5 text-right">Quantità</th>
                      <th className="pb-2.5 text-right">Prezzo</th>
                      <th className="pb-2.5 text-right">Totale</th>
                      <th className="pb-2.5 text-right">P&amp;L Real.</th>
                      <th className="pb-2.5 text-right">Elimina</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogTransactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 lg-num text-xs text-zinc-300">{tx.tx_date}</td>
                        <td className="py-2.5">
                          <span
                            className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              tx.tx_type === 'BUY'
                                ? 'bg-[#30D158]/15 text-[#30D158]'
                                : 'bg-[#FF453A]/15 text-[#FF453A]'
                            }`}
                          >
                            {tx.tx_type}
                          </span>
                        </td>
                    <td className="py-2.5 font-medium text-white">
                      {assetMap.get(tx.asset_id)?.name ?? '—'}
                    </td>
                    <td className="py-2.5 text-xs text-zinc-400">{tx.tag ?? '—'}</td>
                    <td className="py-2.5 text-right lg-num text-zinc-200">
                      {formatQty(tx.quantity)}
                    </td>
                    <td className="py-2.5 text-right lg-num privacy-blur text-zinc-400">
                      {formatEur(tx.unit_price_eur)}
                    </td>
                    <td className="py-2.5 text-right lg-num privacy-blur text-white">
                      {formatEur(tx.total_amount_eur)}
                    </td>
                    <td
                      className={`py-2.5 text-right lg-num text-xs ${
                        tx.realized_pnl_eur !== null ? 'privacy-blur ' : ''
                      }${
                        (tx.realized_pnl_eur ?? 0) >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <span>
                          {tx.realized_pnl_eur !== null
                            ? `${tx.realized_pnl_eur >= 0 ? '+' : ''}${formatEur(tx.realized_pnl_eur)}`
                            : '—'}
                        </span>
                        {tx.tx_type === 'SELL' && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingPnl({
                                mode: 'tx',
                                txId: tx.id,
                                assetId: tx.asset_id,
                                assetName: assetMap.get(tx.asset_id)?.name ?? 'Asset',
                                txDate: tx.tx_date,
                                currentPnl: Number(tx.realized_pnl_eur ?? 0),
                                inputValue:
                                  tx.realized_pnl_eur !== null
                                    ? String(Number(tx.realized_pnl_eur.toFixed(2)))
                                    : '',
                              })
                            }
                            title="Modifica manualmente plusvalenza/minusvalenza"
                            className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteTx(tx.id, tx.asset_id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-[#FF453A] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'liquidity' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Manual Liquidity Accounts */}
          <div className="lg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Landmark className="h-4 w-4 text-zinc-300" />
                Conti Bancari &amp; Liquidità (Manuale)
              </h2>
              <span className="text-sm font-bold text-white lg-num privacy-blur">
                {formatEur(totalLiquidity)}
              </span>
            </div>
            <div className="space-y-3">
              {bankToast && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2 text-xs font-medium text-emerald-200 flex items-center gap-2 animate-fade-in">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{bankToast}</span>
                </div>
              )}
              {bankAccounts.map((bank) => {
                const edit = bankEdits[bank.id] ?? {
                  balance: String(bank.current_balance),
                  note: bank.note ?? '',
                };
                const bankGoal = bank.goal_tag ?? bank.bucket ?? 'liquidity';
                const isDirty =
                  bankEdits[bank.id] !== undefined &&
                  (Number(edit.balance.replace(',', '.')) !== Number(bank.current_balance) ||
                    edit.note !== (bank.note ?? ''));
                const isEditingThis = activeBankId === bank.id || isDirty;
                return (
                  <div
                    key={bank.id}
                    ref={(el) => {
                      bankCardRefs.current[bank.id] = el;
                    }}
                    className={`lg-card-nested p-3.5 space-y-2 transition ${
                      isEditingThis ? 'border-amber-500/50' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white text-sm">{bank.name}</span>
                      <div className="flex items-center gap-1.5">
                        <LiquidSelect
                          value={bankGoal}
                          onChange={(val) => handleToggleBankBucket(bank.id, val)}
                          options={bankGoalOptions}
                          size="xs"
                          alignMenu="right"
                          className="w-40"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveBank(bank.id)}
                          className={`lg-btn px-3 py-1.5 text-xs transition ${
                            isEditingThis
                              ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold shadow-lg shadow-amber-500/20 border border-amber-300/40'
                              : 'lg-btn-secondary'
                          }`}
                        >
                          {isDirty ? 'Salva modifica' : 'Salva saldo'}
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.01"
                        value={edit.balance}
                        onFocus={() => setActiveBankId(bank.id)}
                        onChange={(e) =>
                          setBankEdits((prev) => ({
                            ...prev,
                            [bank.id]: { ...edit, balance: e.target.value },
                          }))
                        }
                        className="lg-input px-3 py-1.5 text-sm lg-num"
                      />
                      <input
                        type="text"
                        placeholder="Nota (es. 4% lordo)"
                        value={edit.note}
                        onFocus={() => setActiveBankId(bank.id)}
                        onChange={(e) =>
                          setBankEdits((prev) => ({
                            ...prev,
                            [bank.id]: { ...edit, note: e.target.value },
                          }))
                        }
                        className="lg-input px-3 py-1.5 text-xs text-zinc-300"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAddBank} className="pt-2 border-t border-white/[0.08] flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Nuovo conto"
                value={newBankName}
                onChange={(e) => setNewBankName(e.target.value)}
                className="lg-input flex-1 min-w-[120px] px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Saldo €"
                value={newBankBal}
                onChange={(e) => setNewBankBal(e.target.value)}
                className="lg-input w-28 px-3 py-1.5 text-sm font-mono"
              />
              <input
                type="text"
                placeholder="Nota"
                value={newBankNote}
                onChange={(e) => setNewBankNote(e.target.value)}
                className="lg-input flex-1 min-w-[120px] px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="lg-btn lg-btn-primary px-3 py-1.5 text-xs"
              >
                + Conto
              </button>
            </form>
          </div>

          {/* PAC Monthly Plan */}
          <div className="lg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Piano PAC Mensile Programmato</h2>
              <span className="text-sm font-bold text-white lg-num privacy-blur">
                {formatEur(
                  pacPlans.filter((p) => p.is_active).reduce((a, p) => a + Number(p.monthly_amount_eur), 0),
                )}
                /mese
              </span>
            </div>
            <div className="space-y-2">
              {pacPlans.map((plan) => {
                const pos = activePositions.find((p) => p.asset.id === plan.asset_id);
                const estQuotes = pos && pos.livePriceEur > 0 ? plan.monthly_amount_eur / pos.livePriceEur : 0;
                const isEditing = editingPac?.id === plan.id;

                if (isEditing && editingPac) {
                  return (
                    <form
                      key={plan.id}
                      onSubmit={handleUpdatePac}
                      className="lg-card-nested p-3 grid grid-cols-12 gap-2 border border-white/25"
                    >
                      <div className="col-span-12">
                        <LiquidSelect
                          value={editingPac.assetId}
                          onChange={(val) =>
                            setEditingPac((prev) => (prev ? { ...prev, assetId: val } : prev))
                          }
                          options={activePositions.map((p) => ({
                            value: p.asset.id,
                            label: p.asset.name,
                          }))}
                          size="xs"
                        />
                      </div>
                      <div className="col-span-7">
                        <input
                          type="number"
                          step="1"
                          min="1"
                          required
                          placeholder="€/mese"
                          value={editingPac.amount}
                          onChange={(e) =>
                            setEditingPac((prev) => (prev ? { ...prev, amount: e.target.value } : prev))
                          }
                          className="lg-input w-full min-w-0 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div className="col-span-5">
                        <input
                          type="number"
                          min="1"
                          max="31"
                          required
                          placeholder="Giorno"
                          value={editingPac.day}
                          onChange={(e) =>
                            setEditingPac((prev) => (prev ? { ...prev, day: e.target.value } : prev))
                          }
                          className="lg-input w-full min-w-0 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div className="col-span-12">
                        <input
                          type="text"
                          placeholder="Nota / Broker"
                          value={editingPac.broker}
                          onChange={(e) =>
                            setEditingPac((prev) => (prev ? { ...prev, broker: e.target.value } : prev))
                          }
                          className="lg-input w-full min-w-0 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="col-span-12 flex items-center gap-2 pt-0.5">
                        <button
                          type="submit"
                          className="lg-btn lg-btn-primary flex-1 py-1.5 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Salva
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPac(null)}
                          className="lg-btn lg-btn-secondary px-3 py-1.5 text-xs shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={plan.id}
                    className="lg-card-nested flex items-center justify-between px-3.5 py-2.5 text-xs gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">
                        {assetMap.get(plan.asset_id)?.name ?? 'Asset'}
                      </div>
                      <div className="text-zinc-400">
                        Giorno {plan.execution_day} • {plan.broker_note ?? 'Mensile'} • ~
                        {estQuotes.toFixed(3)} quote
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="lg-num privacy-blur font-bold text-white">
                        {formatEur(plan.monthly_amount_eur)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPac({
                            id: plan.id,
                            assetId: plan.asset_id,
                            amount: String(plan.monthly_amount_eur),
                            day: String(plan.execution_day),
                            broker: plan.broker_note ?? '',
                          })
                        }
                        title="Modifica PAC"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.from('pac_plans').delete().eq('id', plan.id);
                          await reloadAll();
                        }}
                        title="Elimina PAC"
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-[#FF453A] hover:bg-white/5 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleAddPac} className="pt-2 border-t border-white/[0.08] flex flex-wrap gap-2">
              <LiquidSelect
                value={pacAssetId}
                onChange={setPacAssetId}
                placeholder="Scegli asset..."
                size="xs"
                className="flex-1 min-w-[160px]"
                options={activePositions.map((p) => ({
                  value: p.asset.id,
                  label: p.asset.name,
                }))}
              />
              <input
                type="number"
                step="1"
                placeholder="€/mese"
                value={pacAmount}
                onChange={(e) => setPacAmount(e.target.value)}
                className="lg-input w-24 px-3 py-1.5 text-xs font-mono"
              />
              <input
                type="number"
                min="1"
                max="31"
                placeholder="Giorno"
                value={pacDay}
                onChange={(e) => setPacDay(e.target.value)}
                className="lg-input w-16 px-2 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                placeholder="Nota"
                value={pacBroker}
                onChange={(e) => setPacBroker(e.target.value)}
                className="lg-input w-28 px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="lg-btn lg-btn-primary px-3.5 py-1.5 text-xs"
              >
                Salva PAC
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add New Asset */}
      {showAddAsset && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowAddAsset(false)}
        >
          <form
            onSubmit={handleCreateAsset}
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-pop w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-white">Aggiungi Nuovo Asset</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Ticker Yahoo Finance (es. VWCE.DE, AAPL, BTC-EUR)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newTicker}
                    onChange={(e) => setNewTicker(e.target.value)}
                    placeholder="Es. VWCE.DE"
                    className="lg-input flex-1 px-3 py-2 text-sm uppercase font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleLookup}
                    disabled={lookupLoading}
                    className="lg-btn lg-btn-secondary px-3 py-2 text-xs"
                  >
                    <Search className="h-3.5 w-3.5" />
                    {lookupLoading ? '...' : 'Verifica'}
                  </button>
                </div>
              </div>

              {lookupPreview && (
                <div className="rounded-xl bg-[#30D158]/10 border border-[#30D158]/30 p-3 text-xs text-[#30D158] flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#30D158] shrink-0" />
                  <div>
                    Trovato: <strong>{lookupPreview.name}</strong> — Prezzo live:{' '}
                    <strong>{formatEur(lookupPreview.priceEur)}</strong> ({lookupPreview.currency})
                  </div>
                </div>
              )}
              {lookupError && (
                <div className="rounded-xl bg-[#FF453A]/10 border border-[#FF453A]/30 p-2.5 text-xs text-[#FF453A]">
                  {lookupError}
                </div>
              )}

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Nome Strumento</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Es. Vanguard FTSE All-World (VWCE)"
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Tipologia</label>
                  <LiquidSelect
                    value={newType}
                    onChange={setNewType}
                    size="md"
                    options={['ETF', 'ETC', 'Azione', 'Crypto', 'Oro', 'Obbligazione'].map((t) => ({
                      value: t,
                      label: t,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Valuta nativa</label>
                  <LiquidSelect
                    value={newCurrency}
                    onChange={setNewCurrency}
                    size="md"
                    options={['EUR', 'USD', 'GBP'].map((c) => ({ value: c, label: c }))}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Destinazione / Tag Obiettivo</label>
                <LiquidSelect
                  value={newBucket}
                  onChange={setNewBucket}
                  options={goalOptions}
                  size="md"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddAsset(false)}
                className="lg-btn lg-btn-secondary px-4 py-2 text-sm"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="lg-btn lg-btn-primary px-4 py-2 text-sm"
              >
                Crea &amp; Acquista
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Register BUY */}
      {buyAssetId && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setBuyAssetId(null)}
        >
          <form
            onSubmit={handleConfirmBuy}
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-pop w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <ArrowUpCircle className="h-5 w-5 text-[#30D158]" />
              Registra Acquisto
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Strumento</label>
                <LiquidSelect
                  value={buyAssetId}
                  onChange={setBuyAssetId}
                  size="md"
                  options={buyModalAssetOptions}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Data</label>
                  <input
                    type="date"
                    required
                    value={buyDate}
                    onChange={(e) => setBuyDate(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Tag</label>
                  <LiquidSelect
                    value={buyTag}
                    onChange={setBuyTag}
                    size="md"
                    options={['PAC', 'Single Buy', 'Roundup (TR)', 'Saveback (TR)'].map((t) => ({
                      value: t,
                      label: t,
                    }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Quantità / Quote</label>
                  <input
                    type="number"
                    step="0.00000001"
                    min="0"
                    required
                    value={buyQty}
                    onChange={(e) => setBuyQty(e.target.value)}
                    placeholder="Es. 2"
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Prezzo unitario (€)</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={buyUnitPrice}
                    onChange={(e) => setBuyUnitPrice(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
              </div>
              <div className="lg-card-nested px-3 py-2 text-xs text-zinc-300 flex justify-between">
                <span>Controvalore operazione:</span>
                <strong className="text-white lg-num privacy-blur">
                  {formatEur(
                    (parseFloat(buyQty.replace(',', '.')) || 0) *
                      (parseFloat(buyUnitPrice.replace(',', '.')) || 0),
                  )}
                </strong>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Plus/Minusvalenza manuale (€ — opzionale, sovrascrive la stima)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={
                    sellPreview
                      ? `Stima auto: ${sellPreview.realizedPnlEur >= 0 ? '+' : ''}${sellPreview.realizedPnlEur.toFixed(2)}`
                      : 'Es. 120.50 oppure -45.00'
                  }
                  value={sellManualPnl}
                  onChange={(e) => setSellManualPnl(e.target.value.replace(/[^0-9.,-]/g, ''))}
                  className="lg-input w-full px-3 py-2 text-sm lg-num"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Note</label>
                <input
                  type="text"
                  value={buyNotes}
                  onChange={(e) => setBuyNotes(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBuyAssetId(null)}
                className="lg-btn lg-btn-secondary px-4 py-2 text-sm"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={savingTx}
                className="lg-btn lg-btn-emerald px-4 py-2 text-sm"
              >
                Conferma Acquisto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Register SELL (Partial or 100% Full Exit) */}
      {sellPos && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSellPos(null)}
        >
          <form
            onSubmit={handleConfirmSell}
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-pop w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <ArrowDownCircle className="h-5 w-5 text-[#FF453A]" />
              Vendi / Riduci: {sellPos.asset.name}
            </h3>
            <div className="text-xs text-zinc-400">
              Quote disponibili: <strong className="text-white lg-num">{formatQty(sellPos.quantity)}</strong> •
              PMC attuale: <strong className="text-white lg-num privacy-blur">{formatEur(sellPos.avgCostEur)}</strong>
            </div>

            <div className="flex gap-2">
              {[
                { label: '25%', frac: 0.25 },
                { label: '50%', frac: 0.5 },
                { label: '75%', frac: 0.75 },
                { label: '100% (Tutto)', frac: 1 },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => setSellQty(String(Number((sellPos.quantity * b.frac).toFixed(8))))}
                  className="lg-chip-btn flex-1 justify-center"
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Data Vendita</label>
                <input
                  type="date"
                  required
                  value={sellDate}
                  onChange={(e) => setSellDate(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Quote da vendere</label>
                  <input
                    type="number"
                    step="0.00000001"
                    min="0"
                    max={sellPos.quantity}
                    required
                    value={sellQty}
                    onChange={(e) => setSellQty(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Prezzo vendita (€)</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={sellUnitPrice}
                    onChange={(e) => setSellUnitPrice(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm lg-num"
                  />
                </div>
              </div>

              {sellPreview && (
                <div className="lg-card-nested p-3 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Ricavato lordo:</span>
                    <span className="lg-num privacy-blur text-white">{formatEur(sellPreview.proceedsEur)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">P&amp;L Realizzato:</span>
                    <span
                      className={`lg-num privacy-blur font-semibold ${
                        sellPreview.realizedPnlEur >= 0 ? 'text-[#30D158]' : 'text-[#FF453A]'
                      }`}
                    >
                      {sellPreview.realizedPnlEur >= 0 ? '+' : ''}
                      {formatEur(sellPreview.realizedPnlEur)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Quote residue dopo vendita:</span>
                    <span className="lg-num text-zinc-200">
                      {formatQty(sellPreview.remainingQty)}{' '}
                      {sellPreview.isFullExit && '(Posizione verrà chiusa)'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Plus/Minusvalenza manuale (€ — opzionale, sovrascrive la stima)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={
                    sellPreview
                      ? `Stima auto: ${sellPreview.realizedPnlEur >= 0 ? '+' : ''}${sellPreview.realizedPnlEur.toFixed(2)}`
                      : 'Es. 120.50 oppure -45.00'
                  }
                  value={sellManualPnl}
                  onChange={(e) => setSellManualPnl(e.target.value.replace(/[^0-9.,-]/g, ''))}
                  className="lg-input w-full px-3 py-2 text-sm lg-num"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Note</label>
                <input
                  type="text"
                  value={sellNotes}
                  onChange={(e) => setSellNotes(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSellPos(null)}
                className="lg-btn lg-btn-secondary px-4 py-2 text-sm"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={savingTx || !sellPreview || sellPreview.validSellQty <= 0}
                className="lg-btn bg-[#FF453A] hover:bg-[#ff5a51] text-white px-4 py-2 text-sm disabled:opacity-50"
              >
                {sellPreview?.isFullExit ? 'Chiudi Posizione (100%)' : 'Conferma Vendita'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Manual Edit Realized P&L (Plusvalenza / Minusvalenza) */}
      {editingPnl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingPnl(null)}
        >
          <form
            onSubmit={handleSaveEditedPnl}
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-pop w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Pencil className="h-4 w-4 text-zinc-300" />
                  Modifica Plus/Minusvalenza
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {editingPnl.assetName}
                  {editingPnl.txDate ? ` • Vendita del ${editingPnl.txDate}` : ' • Posizione chiusa'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPnl(null)}
                className="lg-modal-close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs text-zinc-300">
                Importo realizzato reale dal broker (€)
              </label>
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                required
                placeholder="Es. 125.40 oppure -48.90"
                value={editingPnl.inputValue}
                onChange={(e) =>
                  setEditingPnl((prev) =>
                    prev
                      ? { ...prev, inputValue: e.target.value.replace(/[^0-9.,-]/g, '') }
                      : null,
                  )
                }
                className="lg-input w-full px-3 py-2.5 text-base font-semibold lg-num"
              />
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Usa il segno positivo (es. <strong className="text-[#30D158]">120.50</strong>) per una{' '}
                <strong className="text-zinc-200">plusvalenza</strong> o negativo (es.{' '}
                <strong className="text-[#FF453A]">-45.20</strong>) per una{' '}
                <strong className="text-zinc-200">minusvalenza</strong>. Aggiorna subito lo Zainetto Fiscale e la Dashboard.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingPnl(null)}
                className="lg-btn lg-btn-secondary px-4 py-2 text-sm"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={savingPnl}
                className="lg-btn lg-btn-primary px-4 py-2 text-sm disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingPnl ? 'Salvataggio...' : 'Salva P&L'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
