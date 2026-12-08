import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { supabase } from '../lib/supabase';
import { formatEur } from '../lib/financeMath';
import { LiquidSelect } from '../components/LiquidSelect';
import type { Expense, RecurringExpense } from '../types/finance';

export function ExpensesPage() {
  const {
    userId,
    categories,
    subcategories,
    paymentMethods,
    defaultPaymentMethodId,
    expenses,
    recurringExpenses,
    reloadAll,
  } = useFinance();

  const [activeTab, setActiveTab] = useState<'list' | 'recurring'>('list');

  // New Expense Form State
  const todayStr = new Date().toISOString().slice(0, 10);
  const [expDate, setExpDate] = useState(todayStr);
  const [expCatId, setExpCatId] = useState('');
  const [expSubId, setExpSubId] = useState('');
  const [expPmId, setExpPmId] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [savingExp, setSavingExp] = useState(false);

  // Edit modal
  const [editingExp, setEditingExp] = useState<Expense | null>(null);

  // Filters & Sorting
  const [filterYear, setFilterYear] = useState<string>(String(new Date().getFullYear()));
  const [filterMonth, setFilterMonth] = useState<string>('ALL');
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'category' | 'subcategory' | 'method' | 'notes' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'date' || col === 'amount' ? 'desc' : 'asc');
    }
  };

  // Recurring Form State
  const [recCatId, setRecCatId] = useState('');
  const [recSubId, setRecSubId] = useState('');
  const [recPmId, setRecPmId] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recDay, setRecDay] = useState('1');
  const [recStart, setRecStart] = useState(todayStr);
  const [recEnd, setRecEnd] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [savingRec, setSavingRec] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // Initialize default category & payment method
  useEffect(() => {
    if (!expCatId && categories.length > 0) {
      setExpCatId(categories[0].id);
    }
    if (!recCatId && categories.length > 0) {
      setRecCatId(categories[0].id);
    }
  }, [categories, expCatId, recCatId]);

  useEffect(() => {
    if (!expPmId && defaultPaymentMethodId) setExpPmId(defaultPaymentMethodId);
    if (!recPmId && defaultPaymentMethodId) setRecPmId(defaultPaymentMethodId);
  }, [defaultPaymentMethodId, expPmId, recPmId]);

  const activeSubcategories = useMemo(
    () => subcategories.filter((s) => s.category_id === expCatId && s.is_active),
    [subcategories, expCatId],
  );

  const recSubcategories = useMemo(
    () => subcategories.filter((s) => s.category_id === recCatId && s.is_active),
    [subcategories, recCatId],
  );

  // Reset subcategory when category changes
  useEffect(() => {
    if (activeSubcategories.length > 0) {
      if (!activeSubcategories.some((s) => s.id === expSubId)) {
        setExpSubId(activeSubcategories[0].id);
      }
    } else {
      setExpSubId('');
    }
  }, [activeSubcategories, expSubId]);

  useEffect(() => {
    if (recSubcategories.length > 0) {
      if (!recSubcategories.some((s) => s.id === recSubId)) {
        setRecSubId(recSubcategories[0].id);
      }
    } else {
      setRecSubId('');
    }
  }, [recSubcategories, recSubId]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const subMap = useMemo(() => new Map(subcategories.map((s) => [s.id, s])), [subcategories]);
  const pmMap = useMemo(() => new Map(paymentMethods.map((p) => [p.id, p])), [paymentMethods]);

  const filteredExpenses = useMemo(() => {
    const filtered = expenses.filter((e) => {
      if (filterYear !== 'ALL' && !e.expense_date.startsWith(`${filterYear}-`)) return false;
      if (filterMonth !== 'ALL' && e.expense_date.slice(5, 7) !== filterMonth) return false;
      if (filterCat !== 'ALL' && e.category_id !== filterCat) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const catName = catMap.get(e.category_id)?.name.toLowerCase() ?? '';
        const subName = e.subcategory_id ? subMap.get(e.subcategory_id)?.name.toLowerCase() ?? '' : '';
        const notes = (e.notes ?? '').toLowerCase();
        if (!catName.includes(q) && !subName.includes(q) && !notes.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return filtered.slice().sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'date') {
        cmp = a.expense_date.localeCompare(b.expense_date);
      } else if (sortBy === 'category') {
        cmp = (catMap.get(a.category_id)?.name ?? '').localeCompare(
          catMap.get(b.category_id)?.name ?? '',
          'it',
        );
      } else if (sortBy === 'subcategory') {
        cmp = (a.subcategory_id ? subMap.get(a.subcategory_id)?.name ?? '' : '').localeCompare(
          b.subcategory_id ? subMap.get(b.subcategory_id)?.name ?? '' : '',
          'it',
        );
      } else if (sortBy === 'method') {
        cmp = (a.payment_method_id ? pmMap.get(a.payment_method_id)?.name ?? '' : '').localeCompare(
          b.payment_method_id ? pmMap.get(b.payment_method_id)?.name ?? '' : '',
          'it',
        );
      } else if (sortBy === 'notes') {
        cmp = (a.notes ?? '').localeCompare(b.notes ?? '', 'it');
      } else if (sortBy === 'amount') {
        cmp = Number(a.amount) - Number(b.amount);
      }
      if (cmp !== 0) return cmp * dir;
      return b.expense_date.localeCompare(a.expense_date);
    });
  }, [expenses, filterYear, filterMonth, filterCat, searchQuery, catMap, subMap, pmMap, sortBy, sortDir]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((acc, e) => acc + Number(e.amount), 0),
    [filteredExpenses],
  );

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !expCatId || !expAmount) return;
    setSavingExp(true);
    try {
      const { error } = await supabase.from('expenses').insert({
        user_id: userId,
        expense_date: expDate,
        category_id: expCatId,
        subcategory_id: expSubId || null,
        payment_method_id: expPmId || defaultPaymentMethodId,
        amount: parseFloat(expAmount.replace(',', '.')),
        notes: expNotes.trim() || null,
      });
      if (error) throw error;
      setExpAmount('');
      setExpNotes('');
      await reloadAll();
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!confirm('Eliminare questa spesa?')) return;
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (!error) await reloadAll();
  };

  const handleUpdateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExp) return;
    const { error } = await supabase
      .from('expenses')
      .update({
        expense_date: editingExp.expense_date,
        category_id: editingExp.category_id,
        subcategory_id: editingExp.subcategory_id,
        payment_method_id: editingExp.payment_method_id,
        amount: Number(editingExp.amount),
        notes: editingExp.notes,
      })
      .eq('id', editingExp.id);
    if (!error) {
      setEditingExp(null);
      await reloadAll();
    }
  };

  const handleAddRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !recCatId || !recAmount) return;
    setSavingRec(true);
    try {
      const { error } = await supabase.from('recurring_expenses').insert({
        user_id: userId,
        category_id: recCatId,
        subcategory_id: recSubId || null,
        payment_method_id: recPmId || defaultPaymentMethodId,
        amount: parseFloat(recAmount.replace(',', '.')),
        notes: recNotes.trim() || null,
        day_of_month: Math.min(31, Math.max(1, Number(recDay))),
        start_date: recStart,
        end_date: recEnd || null,
        is_active: true,
      });
      if (error) throw error;
      await supabase.rpc('sync_recurring_expenses');
      setRecAmount('');
      setRecNotes('');
      setRecEnd('');
      await reloadAll();
    } finally {
      setSavingRec(false);
    }
  };

  const toggleRecurring = async (rec: RecurringExpense) => {
    await supabase
      .from('recurring_expenses')
      .update({ is_active: !rec.is_active })
      .eq('id', rec.id);
    await reloadAll();
  };

  const deleteRecurring = async (id: string) => {
    if (!confirm('Eliminare questa regola ricorrente? (Le spese già registrate resteranno nello storico)')) return;
    await supabase.from('recurring_expenses').delete().eq('id', id);
    await reloadAll();
  };

  const syncRecurringNow = async () => {
    const { data, error } = await supabase.rpc('sync_recurring_expenses');
    if (!error) {
      setSyncMsg(
        data && data > 0
          ? `Generate ${data} nuove spese ricorrenti scadute.`
          : 'Tutte le spese ricorrenti sono già aggiornate ad oggi.',
      );
      await reloadAll();
      setTimeout(() => setSyncMsg(null), 4000);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Gestione Spese</h1>
          <p className="hidden sm:block text-sm text-zinc-400">
            Inserimento rapido con tendina dipendente e gestione spese mensili ricorrenti
          </p>
        </div>
        <div className="lg-segmented w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`lg-segmented-btn ${activeTab === 'list' ? 'lg-segmented-btn-active' : ''}`}
          >
            Registro Spese
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recurring')}
            className={`lg-segmented-btn ${activeTab === 'recurring' ? 'lg-segmented-btn-active' : ''}`}
          >
            <Repeat className="h-3.5 w-3.5" />
            Ricorrenti ({recurringExpenses.filter((r) => r.is_active).length})
          </button>
        </div>
      </div>

      {activeTab === 'list' ? (
        <>
          {/* Quick Entry Form */}
          <form
            onSubmit={handleAddExpense}
            className="lg-card p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Plus className="h-4 w-4 text-indigo-400" />
              Nuova Spesa
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Data</label>
                <input
                  type="date"
                  required
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Categoria</label>
                <LiquidSelect
                  value={expCatId}
                  onChange={setExpCatId}
                  size="sm"
                  options={categories
                    .filter((c) => c.is_active)
                    .map((c) => ({ value: c.id, label: c.name, color: c.color }))}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sottocategoria</label>
                <LiquidSelect
                  value={expSubId}
                  onChange={setExpSubId}
                  disabled={activeSubcategories.length === 0}
                  placeholder="Nessuna"
                  size="sm"
                  options={activeSubcategories.map((s) => ({ value: s.id, label: s.name }))}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Importo (€)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="0.00"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Metodo</label>
                <LiquidSelect
                  value={expPmId}
                  onChange={setExpPmId}
                  size="sm"
                  options={paymentMethods
                    .filter((p) => p.is_active)
                    .map((p) => ({ value: p.id, label: p.name }))}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Note</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Es. Cena, benzina..."
                    value={expNotes}
                    onChange={(e) => setExpNotes(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={savingExp}
                    className="lg-btn lg-btn-primary shrink-0 px-4 py-2 text-sm"
                  >
                    Salva
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* Filters & Stats */}
          <div className="lg-card p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Cerca note o categoria..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="lg-input pl-9 pr-3 py-2 text-xs sm:text-sm w-52"
                  />
                </div>
                <LiquidSelect
                  value={filterYear}
                  onChange={setFilterYear}
                  size="sm"
                  className="w-36"
                  options={[
                    { value: 'ALL', label: 'Tutti gli anni' },
                    { value: '2025', label: '2025' },
                    { value: '2026', label: '2026' },
                    { value: '2027', label: '2027' },
                  ]}
                />
                <LiquidSelect
                  value={filterMonth}
                  onChange={setFilterMonth}
                  size="sm"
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
                <LiquidSelect
                  value={filterCat}
                  onChange={setFilterCat}
                  size="sm"
                  className="w-44"
                  options={[
                    { value: 'ALL', label: 'Tutte le categorie' },
                    ...categories.map((c) => ({ value: c.id, label: c.name, color: c.color })),
                  ]}
                />
              </div>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-zinc-400">
                  Movimenti: <strong className="text-white lg-num">{filteredExpenses.length}</strong>
                </span>
                <span className="text-zinc-400">
                  Totale filtrato:{' '}
                  <strong className="text-[#0A84FF] lg-num privacy-blur">{formatEur(filteredTotal)}</strong>
                </span>
              </div>
            </div>

            {/* Mobile Apple Wallet Card View + Sort Bar */}
            <div className="md:hidden space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="text-[11px] text-slate-400 shrink-0 mr-1">Ordina:</span>
                {[
                  { id: 'date', label: 'Data' },
                  { id: 'amount', label: 'Importo' },
                  { id: 'category', label: 'Categoria' },
                ].map((c) => {
                  const active = sortBy === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleSort(c.id as typeof sortBy)}
                      className={`lg-chip-btn !py-1 !px-2.5 !text-[11px] shrink-0 ${
                        active ? 'lg-chip-btn-active' : ''
                      }`}
                    >
                      {c.label}
                      {active && (sortDir === 'asc' ? ' ↑' : ' ↓')}
                    </button>
                  );
                })}
              </div>

              {filteredExpenses.map((e) => {
                const cat = catMap.get(e.category_id);
                const sub = e.subcategory_id ? subMap.get(e.subcategory_id) : null;
                const pm = e.payment_method_id ? pmMap.get(e.payment_method_id) : null;
                return (
                  <div
                    key={e.id}
                    className="lg-card-nested p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="mt-1 h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: cat?.color ?? '#6366f1' }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-white text-sm">
                            {cat?.name ?? '—'}
                          </span>
                          {sub && (
                            <span className="text-xs text-slate-300">• {sub.name}</span>
                          )}
                        </div>
                        {e.notes && (
                          <div className="text-xs text-slate-400 truncate mt-0.5">{e.notes}</div>
                        )}
                        <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono">{e.expense_date}</span>
                          {pm && <span>• {pm.name}</span>}
                          {e.recurring_expense_id && (
                            <span className="inline-flex items-center rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                              <Repeat className="h-2.5 w-2.5 mr-0.5" />
                              Ricorrente
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="lg-num privacy-blur font-bold text-white text-sm mr-1">
                        {formatEur(e.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingExp(e)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(e.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    {[
                      { id: 'date', label: 'Data', right: false },
                      { id: 'category', label: 'Categoria', right: false },
                      { id: 'subcategory', label: 'Sottocategoria', right: false },
                      { id: 'method', label: 'Metodo', right: false },
                      { id: 'notes', label: 'Note', right: false },
                      { id: 'amount', label: 'Importo', right: true },
                    ].map((col) => {
                      const active = sortBy === col.id;
                      return (
                        <th key={col.id} className={`pb-2.5 font-medium ${col.right ? 'text-right' : ''}`}>
                          <button
                            type="button"
                            onClick={() => toggleSort(col.id as typeof sortBy)}
                            className={`inline-flex items-center gap-1 hover:text-white transition cursor-pointer ${
                              active ? 'text-indigo-300 font-semibold' : ''
                            }`}
                          >
                            <span>{col.label}</span>
                            {active ? (
                              sortDir === 'asc' ? (
                                <ArrowUp className="h-3 w-3" />
                              ) : (
                                <ArrowDown className="h-3 w-3" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-40" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                    <th className="pb-2.5 font-medium text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredExpenses.map((e) => {
                    const cat = catMap.get(e.category_id);
                    const sub = e.subcategory_id ? subMap.get(e.subcategory_id) : null;
                    const pm = e.payment_method_id ? pmMap.get(e.payment_method_id) : null;
                    return (
                      <tr key={e.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-3 font-mono text-xs text-slate-300">
                          {e.expense_date}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-medium"
                            style={{
                              backgroundColor: `${cat?.color ?? '#6366f1'}20`,
                              color: '#f8fafc',
                            }}
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: cat?.color ?? '#6366f1' }}
                            />
                            {cat?.name ?? '—'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 text-xs">{sub?.name ?? '—'}</td>
                        <td className="py-2.5 pr-3 text-slate-400 text-xs">{pm?.name ?? '—'}</td>
                        <td className="py-2.5 pr-3 text-slate-300 text-xs">
                          <div className="flex items-center gap-1.5">
                            {e.recurring_expense_id && (
                              <span
                                title="Generata automaticamente da regola ricorrente"
                                className="inline-flex items-center rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300"
                              >
                                <Repeat className="h-2.5 w-2.5 mr-1" />
                                Ricorrente
                              </span>
                            )}
                            <span>{e.notes ?? ''}</span>
                          </div>
                        </td>
                        <td className="py-2.5 text-right lg-num privacy-blur font-semibold text-white">
                          {formatEur(e.amount)}
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingExp(e)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(e.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
        </>
      ) : (
        /* Recurring Expenses Tab */
        <div className="space-y-6">
          <form
            onSubmit={handleAddRecurring}
            className="lg-card p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-indigo-400" />
                  Nuova Spesa Mensile Ricorrente
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verrà registrata automaticamente al raggiungimento del giorno impostato fino all&apos;eventuale data di termine.
                </p>
              </div>
              <button
                type="button"
                onClick={syncRecurringNow}
                className="lg-btn lg-btn-secondary px-3 py-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Controlla &amp; Genera Scadute
              </button>
            </div>

            {syncMsg && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                {syncMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Categoria</label>
                <LiquidSelect
                  value={recCatId}
                  onChange={setRecCatId}
                  size="sm"
                  options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sottocategoria</label>
                <LiquidSelect
                  value={recSubId}
                  onChange={setRecSubId}
                  disabled={recSubcategories.length === 0}
                  placeholder="Nessuna"
                  size="sm"
                  options={recSubcategories.map((s) => ({ value: s.id, label: s.name }))}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Importo Mensile (€)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="Es. 259.00"
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Metodo di pagamento</label>
                <LiquidSelect
                  value={recPmId}
                  onChange={setRecPmId}
                  size="sm"
                  options={paymentMethods.map((p) => ({ value: p.id, label: p.name }))}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Giorno del mese (1–31)</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={recDay}
                  onChange={(e) => setRecDay(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Data Inizio</label>
                <input
                  type="date"
                  required
                  value={recStart}
                  onChange={(e) => setRecStart(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Data Termine (opzionale)
                </label>
                <input
                  type="date"
                  value={recEnd}
                  onChange={(e) => setRecEnd(e.target.value)}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Descrizione / Note</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Es. Rata auto, iCloud..."
                    value={recNotes}
                    onChange={(e) => setRecNotes(e.target.value)}
                    className="lg-input w-full px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={savingRec}
                    className="lg-btn lg-btn-primary shrink-0 px-4 py-2 text-sm"
                  >
                    Attiva
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* List of Recurring Rules */}
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5">
            <h3 className="text-sm font-semibold text-white mb-4">Spese Ricorrenti Configurate</h3>
            {recurringExpenses.length === 0 ? (
              <div className="text-sm text-slate-400 py-8 text-center">
                Nessuna spesa ricorrente configurata. Aggiungine una qui sopra (es. Rata auto, iCloud, SIM).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-xs text-slate-400">
                      <th className="pb-2.5">Stato</th>
                      <th className="pb-2.5">Categoria / Sottocategoria</th>
                      <th className="pb-2.5">Descrizione</th>
                      <th className="pb-2.5">Giorno</th>
                      <th className="pb-2.5">Inizio</th>
                      <th className="pb-2.5">Termine</th>
                      <th className="pb-2.5 text-right">Importo</th>
                      <th className="pb-2.5 text-right">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {recurringExpenses.map((rec) => {
                      const cat = catMap.get(rec.category_id);
                      const sub = rec.subcategory_id ? subMap.get(rec.subcategory_id) : null;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-800/30">
                          <td className="py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                rec.is_active
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-slate-700 text-slate-300'
                              }`}
                            >
                              {rec.is_active ? 'Attiva' : 'Conclusa / Pausa'}
                            </span>
                          </td>
                          <td className="py-3">
                            <div className="font-medium text-white">{cat?.name}</div>
                            <div className="text-xs text-slate-400">{sub?.name ?? '—'}</div>
                          </td>
                          <td className="py-3 text-slate-300 text-xs">{rec.notes ?? '—'}</td>
                          <td className="py-3 font-mono text-xs text-slate-200">
                            Ogni {rec.day_of_month} del mese
                          </td>
                          <td className="py-3 font-mono text-xs text-slate-400">{rec.start_date}</td>
                          <td className="py-3 font-mono text-xs text-slate-400">
                            {rec.end_date ?? 'Senza scadenza'}
                          </td>
                          <td className="py-3 text-right lg-num privacy-blur font-semibold text-white">
                            {formatEur(rec.amount)}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleRecurring(rec)}
                                title={rec.is_active ? 'Metti in pausa' : 'Riattiva'}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 cursor-pointer"
                              >
                                {rec.is_active ? (
                                  <PauseCircle className="h-4 w-4" />
                                ) : (
                                  <PlayCircle className="h-4 w-4" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteRecurring(rec.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingExp && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingExp(null)}
        >
          <form
            onSubmit={handleUpdateExpense}
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-pop w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-white">Modifica Spesa</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Data</label>
                <input
                  type="date"
                  value={editingExp.expense_date}
                  onChange={(e) => setEditingExp({ ...editingExp, expense_date: e.target.value })}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Categoria</label>
                <LiquidSelect
                  value={editingExp.category_id}
                  onChange={(nextCat) => {
                    const firstSub = subcategories.find((s) => s.category_id === nextCat);
                    setEditingExp({
                      ...editingExp,
                      category_id: nextCat,
                      subcategory_id: firstSub?.id ?? null,
                    });
                  }}
                  size="md"
                  options={categories.map((c) => ({ value: c.id, label: c.name, color: c.color }))}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Sottocategoria</label>
                <LiquidSelect
                  value={editingExp.subcategory_id ?? ''}
                  onChange={(val) =>
                    setEditingExp({ ...editingExp, subcategory_id: val || null })
                  }
                  placeholder="Nessuna"
                  size="md"
                  options={subcategories
                    .filter((s) => s.category_id === editingExp.category_id)
                    .map((s) => ({ value: s.id, label: s.name }))}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Metodo</label>
                <LiquidSelect
                  value={editingExp.payment_method_id ?? ''}
                  onChange={(val) =>
                    setEditingExp({ ...editingExp, payment_method_id: val || null })
                  }
                  size="md"
                  options={paymentMethods.map((p) => ({ value: p.id, label: p.name }))}
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Importo (€)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingExp.amount}
                  onChange={(e) => setEditingExp({ ...editingExp, amount: Number(e.target.value) })}
                  className="lg-input w-full px-3 py-2 text-sm lg-num"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Note</label>
                <input
                  type="text"
                  value={editingExp.notes ?? ''}
                  onChange={(e) => setEditingExp({ ...editingExp, notes: e.target.value })}
                  className="lg-input w-full px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingExp(null)}
                className="lg-btn lg-btn-secondary px-4 py-2 text-sm"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="lg-btn lg-btn-primary px-4 py-2 text-sm"
              >
                Salva modifiche
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
