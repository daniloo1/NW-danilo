import React, { useState } from 'react';
import { Download, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { changePinCode, supabase } from '../lib/supabase';

export function SettingsPage() {
  const {
    userId,
    settings,
    assetGoals,
    categories,
    subcategories,
    paymentMethods,
    expenses,
    positions,
    assetTransactions,
    incomes,
    reloadAll,
  } = useFinance();

  const [goalInput, setGoalInput] = useState(String(settings?.nw_goal_eur ?? 100000));
  const [houseGoalInput, setHouseGoalInput] = useState(String(settings?.house_goal_eur ?? 35000));
  const [newGoalLabel, setNewGoalLabel] = useState('');
  const [newGoalColor, setNewGoalColor] = useState('#8b5cf6');
  const [newGoalTarget, setNewGoalTarget] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#6366f1');
  const [subInputs, setSubInputs] = useState<Record<string, string>>({});
  const [newPmName, setNewPmName] = useState('');

  // PIN change state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    await supabase.from('user_settings').upsert({
      user_id: userId,
      nw_goal_eur: parseFloat(goalInput) || 100000,
      house_goal_eur: parseFloat(houseGoalInput) || 35000,
      updated_at: new Date().toISOString(),
    });
    await reloadAll();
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
  };

  const handleDeleteAssetGoal = async (id: string, slug: string) => {
    if (slug === 'long_term' || slug === 'house') {
      alert('I tag base Long-Term e Fondo Casa non possono essere eliminati.');
      return;
    }
    if (!confirm('Eliminare questo tag obiettivo? Gli asset associati torneranno su Long-Term.')) return;
    await supabase.from('assets').update({ goal_tag: 'long_term', bucket: 'long_term' }).eq('goal_tag', slug);
    await supabase.from('bank_accounts').update({ goal_tag: 'liquidity', bucket: 'liquidity' }).eq('goal_tag', slug);
    await supabase.from('asset_goals').delete().eq('id', id);
    await reloadAll();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Impostazioni &amp; Database</h1>
          <p className="text-sm text-slate-400">
            Personalizza categorie, sottocategorie, metodo di pagamento standard, PIN e backup
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportExcel}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 px-4 py-2 text-sm font-semibold text-emerald-300 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          Esporta Backup Excel (.xlsx)
        </button>
      </div>

      {/* Goal + Change PIN + Payment Methods */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSaveGoal}
          className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-white">Obiettivi (€)</h2>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Patrimonio Netto</label>
              <input
                type="number"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Fondo Casa</label>
              <input
                type="number"
                value={houseGoalInput}
                onChange={(e) => setHouseGoalInput(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-indigo-500 py-2 text-sm font-semibold text-white cursor-pointer"
          >
            Salva Obiettivi
          </button>
        </form>

        <form
          onSubmit={handleChangePin}
          className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-400" />
            Cambia Codice PIN (6 cifre)
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              maxLength={6}
              pattern="[0-9]{6}"
              required
              placeholder="PIN attuale"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
            <input
              type="password"
              maxLength={6}
              pattern="[0-9]{6}"
              required
              placeholder="Nuovo PIN"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white font-mono"
            />
          </div>
          {pinMsg && (
            <div
              className={`text-xs rounded-lg px-2.5 py-1.5 ${
                pinMsg.type === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {pinMsg.text}
            </div>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 py-2 text-sm font-semibold text-white cursor-pointer"
          >
            Aggiorna PIN
          </button>
        </form>

        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Metodi di Pagamento</h2>
          <div className="flex flex-wrap gap-1.5">
            {paymentMethods.map((pm) => (
              <button
                key={pm.id}
                type="button"
                onClick={() => setDefaultPm(pm.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                  pm.is_default
                    ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {pm.name} {pm.is_default && '★'}
              </button>
            ))}
          </div>
          <form onSubmit={handleAddPaymentMethod} className="flex gap-2">
            <input
              type="text"
              placeholder="Nuovo metodo..."
              value={newPmName}
              onChange={(e) => setNewPmName(e.target.value)}
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              +
            </button>
          </form>
        </div>
      </div>

      {/* Tag Obiettivo Asset & Conti */}
      <div className="lg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Tag Obiettivo per Asset &amp; Conti</h2>
            <p className="text-xs text-slate-400">
              Crea nuovi tag (es. Pensione, Trading, Emergenza) selezionabili nel Portafoglio
            </p>
          </div>
          <form onSubmit={handleAddAssetGoal} className="flex flex-wrap items-center gap-2">
            <input
              type="color"
              value={newGoalColor}
              onChange={(e) => setNewGoalColor(e.target.value)}
              className="h-9 w-9 rounded-lg bg-slate-950 border border-slate-700 cursor-pointer"
            />
            <input
              type="text"
              placeholder="Nome tag (es. Pensione)..."
              value={newGoalLabel}
              onChange={(e) => setNewGoalLabel(e.target.value)}
              className="lg-input px-3 py-1.5 text-sm"
            />
            <input
              type="number"
              placeholder="Target € (opz.)"
              value={newGoalTarget}
              onChange={(e) => setNewGoalTarget(e.target.value)}
              className="lg-input w-32 px-3 py-1.5 text-sm font-mono"
            />
            <button
              type="submit"
              className="lg-btn lg-btn-primary px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Aggiungi Tag
            </button>
          </form>
        </div>
        <div className="flex flex-wrap gap-2">
          {assetGoals.map((g) => (
            <div
              key={g.id}
              className="lg-card-nested inline-flex items-center gap-2 px-3 py-1.5 text-xs"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: g.color }} />
              <span className="font-semibold text-white">{g.label}</span>
              {g.target_eur && (
                <span className="text-slate-400 font-mono">
                  (target {Number(g.target_eur).toLocaleString('it-IT')} €)
                </span>
              )}
              {g.slug !== 'long_term' && g.slug !== 'house' && (
                <button
                  type="button"
                  onClick={() => handleDeleteAssetGoal(g.id, g.slug)}
                  className="text-slate-500 hover:text-rose-400 cursor-pointer ml-1"
                  title="Elimina tag"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Categories & Subcategories Manager */}
      <div className="lg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">Categorie &amp; Sottocategorie Spese</h2>
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value)}
              className="h-9 w-9 rounded-lg bg-slate-950 border border-slate-700 cursor-pointer"
            />
            <input
              type="text"
              placeholder="Nuova categoria..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Categoria
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => {
            const subs = subcategories.filter((s) => s.category_id === cat.id);
            return (
              <div
                key={cat.id}
                className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-white text-sm">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span>{cat.name}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {subs.map((sub) => (
                    <span
                      key={sub.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 border border-slate-800 px-2 py-1 text-xs text-slate-300"
                    >
                      {sub.name}
                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.from('subcategories').delete().eq('id', sub.id);
                          await reloadAll();
                        }}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Aggiungi sottocategoria..."
                    value={subInputs[cat.id] ?? ''}
                    onChange={(e) =>
                      setSubInputs((prev) => ({ ...prev, [cat.id]: e.target.value }))
                    }
                    className="flex-1 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddSubcategory(cat.id)}
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
                  >
                    +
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
