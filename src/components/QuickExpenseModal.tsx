import React, { useEffect, useMemo, useState } from 'react';
import { Check, Receipt, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { supabase } from '../lib/supabase';
import { LiquidSelect } from './LiquidSelect';

interface QuickExpenseModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}

export function QuickExpenseModal({ open, onClose, onSaved }: QuickExpenseModalProps) {
  const {
    userId,
    categories,
    subcategories,
    paymentMethods,
    defaultPaymentMethodId,
    reloadAll,
  } = useFinance();

  const [amount, setAmount] = useState('');
  const [catId, setCatId] = useState('');
  const [subId, setSubId] = useState('');
  const [pmId, setPmId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(new Date().toISOString().slice(0, 10));
    if (!catId && categories.length > 0) setCatId(categories[0].id);
    if (!pmId && defaultPaymentMethodId) setPmId(defaultPaymentMethodId);
  }, [open, categories, catId, defaultPaymentMethodId, pmId]);

  const activeSubs = useMemo(
    () => subcategories.filter((s) => s.category_id === catId && s.is_active),
    [subcategories, catId],
  );

  useEffect(() => {
    if (activeSubs.length > 0) {
      if (!activeSubs.some((s) => s.id === subId)) {
        setSubId(activeSubs[0].id);
      }
    } else {
      setSubId('');
    }
  }, [activeSubs, subId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(amount.replace(',', '.'));
    if (!userId || !catId || !(parsed > 0)) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('expenses').insert({
        user_id: userId,
        expense_date: date,
        category_id: catId,
        subcategory_id: subId || null,
        payment_method_id: pmId || defaultPaymentMethodId,
        amount: parsed,
        notes: notes.trim() || null,
      });
      if (error) throw error;
      const catName = categories.find((c) => c.id === catId)?.name ?? 'Spesa';
      setAmount('');
      setNotes('');
      onClose();
      onSaved?.(`Registrata spesa ${catName}: ${parsed.toFixed(2)} €`);
      await reloadAll();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="lg-popover lg-animate-sheet w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Receipt className="h-4 w-4 text-indigo-400" />
            Inserimento Spesa Rapido
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-xs text-slate-400 mb-1">Importo (€)</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              autoFocus
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-indigo-500/40 px-3 py-2.5 text-lg font-bold text-white font-mono focus:outline-none focus:border-indigo-400"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-xs text-slate-400 mb-1">Data</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Categoria</label>
            <LiquidSelect
              value={catId}
              onChange={setCatId}
              size="md"
              options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Sottocategoria</label>
            <LiquidSelect
              value={subId}
              onChange={setSubId}
              disabled={activeSubs.length === 0}
              placeholder="Nessuna"
              size="md"
              options={activeSubs.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Metodo</label>
            <LiquidSelect
              value={pmId}
              onChange={setPmId}
              size="md"
              options={paymentMethods.map((pm) => ({ value: pm.id, label: pm.name }))}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Nota / Tag</label>
            <input
              type="text"
              placeholder="Es. Esselunga, Benzina..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="lg-input w-full px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="lg-btn lg-btn-primary w-full py-3 text-sm"
        >
          <Check className="h-4 w-4" />
          {saving ? 'Salvataggio...' : 'Salva Spesa'}
        </button>
      </form>
    </div>
  );
}
