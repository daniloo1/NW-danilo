import React, { useState } from 'react';
import { Check, Download, FileText, KeyRound, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { changePinCode, supabase } from '../lib/supabase';
import { buildFullAiExportReport } from '../lib/portfolioAdvisor';
import type { Category } from '../types/finance';

const DEFAULT_UNCATEGORIZED_NAME = 'Senza categoria';

export function SettingsPage() {
  const {
    userId,
    selectedYear,
    settings,
    assetGoals,
    categories,
    subcategories,
    paymentMethods,
    expenses,
    recurringExpenses,
    bankAccounts,
    positions,
    activePositions,
    closedPositions,
    pacPlans,
    snapshots,
    assetTransactions,
    incomes,
    totalNetWorth,
    totalLiquidity,
    operationalLiquidityTotal,
    totalInvestmentsValue,
    totalInvestmentsCost,
    totalPortfolioPnl,
    totalRealizedPnl,
    reloadAll,
  } = useFinance();
  const { toast, confirmDialog } = useFeedback();

  const [goalInput, setGoalInput] = useState(String(settings?.nw_goal_eur ?? 100000));
  const [goalTargetEdits, setGoalTargetEdits] = useState<Record<string, string>>({});
  const [editingGoal, setEditingGoal] = useState<{
    id: string;
    slug: string;
    label: string;
    color: string;
    targetEur: string;
  } | null>(null);
  const [newGoalLabel, setNewGoalLabel] = useState('');
  const [newGoalColor, setNewGoalColor] = useState('#8b5cf6');
  const [newGoalTarget, setNewGoalTarget] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#71717a');
  const [subInputs, setSubInputs] = useState<Record<string, string>>({});
  const [editingCat, setEditingCat] = useState<{ id: string; name: string; color: string } | null>(null);
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);
  const [newPmName, setNewPmName] = useState('');

  // PIN change state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;

    // Update each asset_goal target_eur edited in Obiettivi (€)
    let syncedHouseGoal = settings?.house_goal_eur ?? 35000;
    for (const g of assetGoals) {
      if (goalTargetEdits[g.id] !== undefined) {
        const raw = goalTargetEdits[g.id].trim();
        const parsed = raw === '' ? null : parseFloat(raw);
        await supabase
          .from('asset_goals')
          .update({ target_eur: parsed !== null && Number.isFinite(parsed) ? parsed : null })
          .eq('id', g.id);
        if (g.slug === 'house' && parsed !== null && Number.isFinite(parsed)) {
          syncedHouseGoal = parsed;
        }
      } else if (g.slug === 'house' && g.target_eur !== null) {
        syncedHouseGoal = Number(g.target_eur);
      }
    }

    await supabase.from('user_settings').upsert({
      user_id: userId,
      nw_goal_eur: parseFloat(goalInput) || 100000,
      house_goal_eur: syncedHouseGoal,
      updated_at: new Date().toISOString(),
    });
    setGoalTargetEdits({});
    await reloadAll();
    toast({ message: 'Obiettivi salvati e sincronizzati con i tuoi tag', type: 'success' });
  };

  const handleSaveAssetGoalEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoal || !editingGoal.label.trim()) return;
    const rawTarget = editingGoal.targetEur.trim();
    const parsedTarget = rawTarget === '' ? null : parseFloat(rawTarget);
    const validTarget =
      parsedTarget !== null && Number.isFinite(parsedTarget) ? parsedTarget : null;

    await supabase
      .from('asset_goals')
      .update({
        label: editingGoal.label.trim(),
        color: editingGoal.color,
        target_eur: validTarget,
      })
      .eq('id', editingGoal.id);

    if (editingGoal.slug === 'house' && validTarget !== null && userId) {
      await supabase
        .from('user_settings')
        .update({ house_goal_eur: validTarget, updated_at: new Date().toISOString() })
        .eq('user_id', userId);
    }

    setEditingGoal(null);
    await reloadAll();
    toast({
      message: `Tag "${editingGoal.label.trim()}" aggiornato in tutta l'app`,
      type: 'success',
    });
  };

  const handleAddAssetGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newGoalLabel.trim()) return;
    const slug = newGoalLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!slug) return;
    await supabase.from('asset_goals').upsert(
      {
        user_id: userId,
        slug,
        label: newGoalLabel.trim(),
        color: newGoalColor,
        target_eur: newGoalTarget ? parseFloat(newGoalTarget) : null,
        sort_order: assetGoals.length,
      },
      { onConflict: 'user_id,slug' },
    );
    setNewGoalLabel('');
    setNewGoalTarget('');
    await reloadAll();
    toast({ message: 'Nuovo tag obiettivo creato', type: 'success' });
  };

  const handleDeleteAssetGoal = async (id: string, slug: string) => {
    if (slug === 'long_term' || assetGoals.length <= 1) {
      toast({
        message: 'Almeno il tag principale Long-Term deve restare attivo (puoi comunque rinominarlo con la matita).',
        type: 'info',
      });
      return;
    }
    const ok = await confirmDialog({
      title: 'Elimina tag obiettivo',
      message: 'Gli asset associati verranno spostati automaticamente su Long-Term e i conti su Liquidità.',
      confirmLabel: 'Elimina',
      destructive: true,
    });
    if (!ok) return;
    await supabase.from('assets').update({ goal_tag: 'long_term', bucket: 'long_term' }).eq('goal_tag', slug);
    await supabase.from('bank_accounts').update({ goal_tag: 'liquidity', bucket: 'liquidity' }).eq('goal_tag', slug);
    await supabase.from('asset_goals').delete().eq('id', id);
    await reloadAll();
    toast({ message: 'Tag obiettivo eliminato', type: 'info' });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newCatName.trim()) return;
    await supabase.from('categories').insert({
      user_id: userId,
      name: newCatName.trim(),
      color: newCatColor,
      sort_order: categories.length,
    });
    setNewCatName('');
    await reloadAll();
  };

  const handleAddSubcategory = async (catId: string) => {
    const val = (subInputs[catId] ?? '').trim();
    if (!userId || !val) return;
    await supabase.from('subcategories').insert({
      user_id: userId,
      category_id: catId,
      name: val,
      sort_order: subcategories.filter((s) => s.category_id === catId).length,
    });
    setSubInputs((prev) => ({ ...prev, [catId]: '' }));
    await reloadAll();
  };

  const handleSaveCategoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editingCat.name.trim()) return;
    await supabase
      .from('categories')
      .update({
        name: editingCat.name.trim(),
        color: editingCat.color,
      })
      .eq('id', editingCat.id);
    setEditingCat(null);
    await reloadAll();
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!userId) return;
    if (cat.name.trim().toLowerCase() === DEFAULT_UNCATEGORIZED_NAME.toLowerCase()) return;

    const expCount = expenses.filter((e) => e.category_id === cat.id).length;
    const msg =
      expCount > 0
        ? `Le ${expCount} spese associate verranno spostate automaticamente in "${DEFAULT_UNCATEGORIZED_NAME}".`
        : `Verranno eliminate anche le relative sottocategorie.`;
    const ok = await confirmDialog({
      title: `Elimina "${cat.name}"`,
      message: msg,
      confirmLabel: 'Elimina categoria',
      destructive: true,
    });
    if (!ok) return;

    setDeletingCatId(cat.id);
    try {
      let fallback = categories.find(
        (c) =>
          c.id !== cat.id &&
          c.name.trim().toLowerCase() === DEFAULT_UNCATEGORIZED_NAME.toLowerCase(),
      );

      if (!fallback) {
        const { data: created, error: createErr } = await supabase
          .from('categories')
          .insert({
            user_id: userId,
            name: DEFAULT_UNCATEGORIZED_NAME,
            color: '#71717a',
            sort_order: 999,
          })
          .select()
          .single();
        if (createErr) throw createErr;
        fallback = created as Category;
      }

      const { error: expErr } = await supabase
        .from('expenses')
        .update({ category_id: fallback.id, subcategory_id: null })
        .eq('category_id', cat.id);
      if (expErr) throw expErr;

      const { error: recErr } = await supabase
        .from('recurring_expenses')
        .update({ category_id: fallback.id, subcategory_id: null })
        .eq('category_id', cat.id);
      if (recErr) throw recErr;

      const { error: subErr } = await supabase
        .from('subcategories')
        .delete()
        .eq('category_id', cat.id);
      if (subErr) throw subErr;

      const { error: catErr } = await supabase.from('categories').delete().eq('id', cat.id);
      if (catErr) throw catErr;

      if (editingCat?.id === cat.id) setEditingCat(null);
      await reloadAll();
      toast({
        message: `Categoria "${cat.name}" eliminata`,
        type: 'info',
      });
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Errore eliminazione categoria',
        type: 'error',
      });
    } finally {
      setDeletingCatId(null);
    }
  };

  const handleDeleteSubcategory = async (subId: string) => {
    await supabase.from('expenses').update({ subcategory_id: null }).eq('subcategory_id', subId);
    await supabase
      .from('recurring_expenses')
      .update({ subcategory_id: null })
      .eq('subcategory_id', subId);
    await supabase.from('subcategories').delete().eq('id', subId);
    await reloadAll();
  };

  const handleAddPaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !newPmName.trim()) return;
    await supabase.from('payment_methods').insert({
      user_id: userId,
      name: newPmName.trim(),
      is_default: false,
    });
    setNewPmName('');
    await reloadAll();
  };

  const setDefaultPm = async (id: string) => {
    if (!userId) return;
    await supabase.from('payment_methods').update({ is_default: false }).eq('user_id', userId);
    await supabase.from('payment_methods').update({ is_default: true }).eq('id', id);
    await reloadAll();
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    try {
      await changePinCode(currentPin, newPin);
      setPinMsg({ type: 'ok', text: 'PIN aggiornato e criptato con successo!' });
      setCurrentPin('');
      setNewPin('');
    } catch (err) {
      setPinMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Errore cambio PIN',
      });
    }
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const subMap = new Map(subcategories.map((s) => [s.id, s.name]));
    const pmMap = new Map(paymentMethods.map((p) => [p.id, p.name]));

    const speseRows = expenses.map((e) => ({
      Data: e.expense_date,
      Categoria: catMap.get(e.category_id) ?? '',
      Sottocategoria: e.subcategory_id ? subMap.get(e.subcategory_id) ?? '' : '',
      Metodo: e.payment_method_id ? pmMap.get(e.payment_method_id) ?? '' : '',
      Importo: e.amount,
      Note: e.notes ?? '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(speseRows), 'Spese');

    const portRows = positions.map((p) => ({
      Strumento: p.asset.name,
      Ticker: p.asset.ticker_yahoo,
      Stato: p.isClosed ? 'Chiuso' : 'Attivo',
      Quote: p.quantity,
      PMC_EUR: p.avgCostEur,
      Prezzo_Live_EUR: p.livePriceEur,
      Valore_EUR: p.marketValueEur,
      PnL_Non_Realizzato: p.unrealizedPnlEur,
      PnL_Realizzato: p.realizedPnlEur,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(portRows), 'Portafoglio');

    const txRows = assetTransactions.map((t) => ({
      Data: t.tx_date,
      Tipo: t.tx_type,
      Tag: t.tag ?? '',
      Quantita: t.quantity,
      Prezzo_EUR: t.unit_price_eur,
      Totale_EUR: t.total_amount_eur,
      PnL_Realizzato: t.realized_pnl_eur ?? '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'Movimenti Asset');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(incomes), 'Stipendi');

    XLSX.writeFile(wb, `NW_Danilo_Export_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportTextForAi = () => {
    const report = buildFullAiExportReport({
      selectedYear,
      nwGoal: settings?.nw_goal_eur ?? 100000,
      houseGoal: settings?.house_goal_eur ?? 35000,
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
      investorProfile: settings?.target_allocation_json?.investorProfile,
      macroTargets: settings?.target_allocation_json?.macroTargets,
    });
    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NW_Danilo_Report_AI_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ message: 'Report testuale completo scaricato per AI', type: 'success' });
  };

  return (
    <div className="space-y-6">
      <div className="lg-page-header">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Impostazioni &amp; Database</h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Personalizza obiettivi, tag portafoglio, categorie spese, metodo standard, PIN e backup
          </p>
        </div>
        <div className="lg-header-actions">
          <button
            type="button"
            onClick={handleExportTextForAi}
            className="lg-btn lg-btn-secondary h-9 px-3.5 text-xs sm:text-sm"
          >
            <FileText className="h-4 w-4 text-[#30D158]" />
            Report AI (.txt)
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="lg-btn lg-btn-emerald h-9 px-3.5 text-xs sm:text-sm"
          >
            <Download className="h-4 w-4" />
            Esporta Backup (.xlsx)
          </button>
        </div>
      </div>

      {/* Goal + Change PIN + Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSaveGoal}
          className="lg-card p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Obiettivi (€)</h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Collegati direttamente ai tuoi Tag Obiettivo qui sotto: modifica i target in euro o gestisci i tag per aggiungerli/rimuoverli.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-zinc-300 font-medium mb-1">
                  Patrimonio Netto
                </label>
                <input
                  type="number"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  className="lg-input w-full h-9 px-3 text-sm lg-num"
                />
              </div>
              {assetGoals.map((g) => {
                const val =
                  goalTargetEdits[g.id] !== undefined
                    ? goalTargetEdits[g.id]
                    : g.target_eur !== null
                    ? String(g.target_eur)
                    : '';
                return (
                  <div key={g.id}>
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 mb-1 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: g.color }}
                      />
                      <span className="truncate">{g.label}</span>
                    </label>
                    <input
                      type="number"
                      placeholder="Nessun target"
                      value={val}
                      onChange={(e) =>
                        setGoalTargetEdits((prev) => ({ ...prev, [g.id]: e.target.value }))
                      }
                      className="lg-input w-full h-9 px-3 text-sm lg-num"
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <button
            type="submit"
            className="lg-btn lg-btn-primary w-full h-10 text-sm"
          >
            Salva Obiettivi
          </button>
        </form>

        <form
          onSubmit={handleChangePin}
          className="lg-card p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-zinc-300" />
              Cambia Codice PIN (6 cifre)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">PIN attuale</label>
                <input
                  type="password"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  required
                  placeholder="••••••"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  className="lg-input w-full h-10 px-3 text-sm lg-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">Nuovo PIN</label>
                <input
                  type="password"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  required
                  placeholder="••••••"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="lg-input w-full h-10 px-3 text-sm lg-num"
                />
              </div>
            </div>
            {pinMsg && (
              <div
                className={`text-xs rounded-xl px-3 py-2 ${
                  pinMsg.type === 'ok'
                    ? 'bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30'
                    : 'bg-[#FF453A]/15 text-[#FF453A] border border-[#FF453A]/30'
                }`}
              >
                {pinMsg.text}
              </div>
            )}
          </div>
          <button
            type="submit"
            className="lg-btn lg-btn-secondary w-full h-10 text-sm"
          >
            Aggiorna PIN
          </button>
        </form>

        <div className="lg-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Metodi di Pagamento</h2>
              <span className="text-[11px] text-zinc-400">Tocca per predefinito</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {paymentMethods.map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setDefaultPm(pm.id)}
                  className={`lg-chip-btn ${pm.is_default ? 'lg-chip-btn-active' : ''}`}
                >
                  <span>{pm.name}</span>
                  {pm.is_default && <span className="text-amber-300 text-[11px]">★</span>}
                </button>
              ))}
            </div>
          </div>
          <form onSubmit={handleAddPaymentMethod} className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Nuovo metodo (es. Satispay)..."
              value={newPmName}
              onChange={(e) => setNewPmName(e.target.value)}
              className="lg-input flex-1 min-w-0 h-10 px-3 text-sm"
            />
            <button
              type="submit"
              className="lg-btn lg-btn-primary h-10 px-4 text-xs shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Aggiungi
            </button>
          </form>
        </div>
      </div>

      {/* Tag Obiettivo Asset & Conti */}
      <div className="lg-card p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-white">Tag Obiettivo per Asset &amp; Conti</h2>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Ogni tag rappresenta un tuo progetto finanziario (es. <strong className="text-white">Long-Term</strong>,{' '}
            <strong className="text-white">Fondo Casa</strong>, <strong className="text-white">Fondo Auto</strong>,{' '}
            <strong className="text-white">Pensione</strong>).
          </p>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            • <strong className="text-zinc-200">Aggiungendo o rinominando un tag</strong>, si aggiornano automaticamente i selettori di categoria in <strong className="text-zinc-200">Portafoglio</strong>, <strong className="text-zinc-200">Strategia &amp; Asset Allocation</strong>, <strong className="text-zinc-200">Simulatore PAC</strong> e gli <strong className="text-zinc-200">Obiettivi (€)</strong> qui sopra.<br />
            • <strong className="text-zinc-200">Eliminando un tag</strong>, gli asset collegati vengono spostati in sicurezza su <strong className="text-zinc-200">Long-Term</strong> senza perdere alcun dato.
          </p>
        </div>

        <form
          onSubmit={handleAddAssetGoal}
          className="lg-card-nested p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
        >
          <div className="sm:col-span-5 flex items-center gap-2.5">
            <label
              className="lg-color-dot"
              style={{ backgroundColor: newGoalColor }}
              title="Scegli colore tag"
            >
              <input
                type="color"
                value={newGoalColor}
                onChange={(e) => setNewGoalColor(e.target.value)}
              />
            </label>
            <input
              type="text"
              placeholder="Nome progetto (es. Fondo Auto, Pensione)..."
              value={newGoalLabel}
              onChange={(e) => setNewGoalLabel(e.target.value)}
              className="lg-input flex-1 min-w-0 h-10 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <input
              type="number"
              placeholder="Target € (opzionale)"
              value={newGoalTarget}
              onChange={(e) => setNewGoalTarget(e.target.value)}
              className="lg-input w-full h-10 px-3 text-sm lg-num"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="lg-btn lg-btn-primary w-full h-10 px-4 text-xs sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              Aggiungi Tag
            </button>
          </div>
        </form>

        <div className="flex flex-wrap gap-2">
          {assetGoals.map((g) => {
            const isEditing = editingGoal?.id === g.id;
            if (isEditing && editingGoal) {
              return (
                <form
                  key={g.id}
                  onSubmit={handleSaveAssetGoalEdit}
                  className="lg-card-nested p-2.5 flex flex-wrap items-center gap-2 border border-white/25 w-full sm:w-auto"
                >
                  <label
                    className="lg-color-dot !h-7 !w-7"
                    style={{ backgroundColor: editingGoal.color }}
                    title="Cambia colore"
                  >
                    <input
                      type="color"
                      value={editingGoal.color}
                      onChange={(e) =>
                        setEditingGoal((prev) => (prev ? { ...prev, color: e.target.value } : prev))
                      }
                    />
                  </label>
                  <input
                    type="text"
                    value={editingGoal.label}
                    onChange={(e) =>
                      setEditingGoal((prev) => (prev ? { ...prev, label: e.target.value } : prev))
                    }
                    className="lg-input h-8 px-2.5 text-xs w-36"
                    placeholder="Nome tag"
                    required
                  />
                  <input
                    type="number"
                    value={editingGoal.targetEur}
                    onChange={(e) =>
                      setEditingGoal((prev) =>
                        prev ? { ...prev, targetEur: e.target.value } : prev,
                      )
                    }
                    className="lg-input h-8 px-2.5 text-xs w-28 lg-num"
                    placeholder="Target €"
                  />
                  <button
                    type="submit"
                    className="lg-btn lg-btn-primary h-8 px-2.5 text-xs"
                    title="Salva modifiche tag"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingGoal(null)}
                    className="lg-btn lg-btn-secondary h-8 px-2 text-xs"
                    title="Annulla"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={g.id}
                className="lg-chip-btn !cursor-default"
              >
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                <span className="font-semibold text-white">{g.label}</span>
                {g.target_eur && (
                  <span className="text-zinc-400 lg-num text-[11px]">
                    • {Number(g.target_eur).toLocaleString('it-IT')} €
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setEditingGoal({
                      id: g.id,
                      slug: g.slug,
                      label: g.label,
                      color: g.color,
                      targetEur: g.target_eur !== null ? String(g.target_eur) : '',
                    })
                  }
                  className="text-zinc-500 hover:text-white cursor-pointer ml-1"
                  title="Rinomina o modifica target"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                {g.slug !== 'long_term' && assetGoals.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAssetGoal(g.id, g.slug)}
                    className="text-zinc-500 hover:text-[#FF453A] cursor-pointer"
                    title="Elimina tag"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Categories & Subcategories Manager */}
      <div className="lg-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Categorie &amp; Sottocategorie Spese</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Rinomina o elimina categorie: eliminando una categoria le relative spese passano a &ldquo;{DEFAULT_UNCATEGORIZED_NAME}&rdquo;
            </p>
          </div>
          <form onSubmit={handleAddCategory} className="flex items-center gap-2.5">
            <label
              className="lg-color-dot"
              style={{ backgroundColor: newCatColor }}
              title="Scegli colore categoria"
            >
              <input
                type="color"
                value={newCatColor}
                onChange={(e) => setNewCatColor(e.target.value)}
              />
            </label>
            <input
              type="text"
              placeholder="Nuova categoria..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="lg-input flex-1 sm:w-52 h-10 px-3 text-sm"
            />
            <button
              type="submit"
              className="lg-btn lg-btn-primary h-10 px-4 text-xs sm:text-sm shrink-0"
            >
              <Plus className="h-4 w-4" />
              Categoria
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => {
            const subs = subcategories.filter((s) => s.category_id === cat.id);
            const isDefaultFallback =
              cat.name.trim().toLowerCase() === DEFAULT_UNCATEGORIZED_NAME.toLowerCase();
            const isEditing = editingCat?.id === cat.id;

            return (
              <div
                key={cat.id}
                className="lg-card-nested p-4 space-y-3"
              >
                {isEditing && editingCat ? (
                  <form onSubmit={handleSaveCategoryEdit} className="flex items-center gap-2">
                    <label
                      className="lg-color-dot !w-7 !h-7"
                      style={{ backgroundColor: editingCat.color }}
                      title="Cambia colore"
                    >
                      <input
                        type="color"
                        value={editingCat.color}
                        onChange={(e) =>
                          setEditingCat((prev) => (prev ? { ...prev, color: e.target.value } : prev))
                        }
                      />
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={editingCat.name}
                      onChange={(e) =>
                        setEditingCat((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                      }
                      className="lg-input flex-1 min-w-0 h-8 px-2.5 text-xs font-medium"
                    />
                    <button
                      type="submit"
                      title="Salva nome"
                      className="p-1.5 rounded-lg bg-white/10 text-[#30D158] hover:bg-white/15 cursor-pointer shrink-0"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCat(null)}
                      title="Annulla"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-white text-sm min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate">{cat.name}</span>
                      {isDefaultFallback && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-400 shrink-0">
                          Default
                        </span>
                      )}
                    </div>
                    {!isDefaultFallback && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCat({ id: cat.id, name: cat.name, color: cat.color })
                          }
                          title="Rinomina / modifica categoria"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer transition"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingCatId === cat.id}
                          onClick={() => handleDeleteCategory(cat)}
                          title="Elimina categoria"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-[#FF453A] hover:bg-white/5 cursor-pointer transition disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {subs.map((sub) => (
                    <span
                      key={sub.id}
                      className="lg-chip-btn !py-1 !px-2.5 !text-[11px] !cursor-default"
                    >
                      {sub.name}
                      <button
                        type="button"
                        onClick={() => handleDeleteSubcategory(sub.id)}
                        title="Elimina sottocategoria"
                        className="text-zinc-500 hover:text-[#FF453A] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Aggiungi sottocategoria..."
                    value={subInputs[cat.id] ?? ''}
                    onChange={(e) =>
                      setSubInputs((prev) => ({ ...prev, [cat.id]: e.target.value }))
                    }
                    className="lg-input flex-1 min-w-0 h-9 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddSubcategory(cat.id)}
                    className="lg-btn lg-btn-secondary h-9 px-3 text-xs shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
