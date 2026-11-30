import React, { useEffect, useMemo, useState } from 'react';
import { Check, Receipt, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { supabase } from '../lib/supabase';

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
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-slate-900 border border-slate-700 p-5 sm:p-6 space-y-4 pb-8 sm:pb-6"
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
            <select
              value={catId}
              onChange={(e) => setCatId(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Sottocategoria</label>
            <select
              value={subId}
              onChange={(e) => setSubId(e.target.value)}
              disabled={activeSubs.length === 0}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white disabled:opacity-50"
            >
              {activeSubs.length === 0 && <option value="">Nessuna</option>}
              {activeSubs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Metodo</label>
            <select
              value={pmId}
              onChange={(e) => setPmId(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            >
              {paymentMethods.map((pm) => (
                <option key={pm.id} value={pm.id}>
                  {pm.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Nota / Tag</label>
            <input
              type="text"
              placeholder="Es. Esselunga, Benzina..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          {saving ? 'Salvataggio...' : 'Salva Spesa'}
        </button>
      </form>
    </div>
  );
}
