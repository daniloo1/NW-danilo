import React, { useMemo, useState } from 'react';
import { Check, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useFeedback } from '../context/FeedbackContext';
import { supabase } from '../lib/supabase';
import { formatEur } from '../lib/financeMath';
import { LiquidSelect } from './LiquidSelect';

interface ParsedCsvRow {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  notes: string;
  categoryId: string;
  selected: boolean;
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out.map((s) => s.replace(/^"|"$/g, '').trim());
}

function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  const ymdSlash = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
  }
  return null;
}

function parseFlexibleAmount(raw: string): number | null {
  const cleaned = raw.replace(/[€\s]/g, '').trim();
  if (!cleaned) return null;
  // Detect Italian format 1.234,56 vs US 1,234.56
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized =
      cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const num = parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

export function CsvExpenseImportModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { userId, categories, subcategories, defaultPaymentMethodId, reloadAll } = useFinance();
  const { toast } = useFeedback();

  const activeCategories = useMemo(
    () => categories.filter((c) => c.is_active),
    [categories],
  );
  const [defaultCatId, setDefaultCatId] = useState<string>(() => activeCategories[0]?.id ?? '');
  const [onlyNegative, setOnlyNegative] = useState(true);
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const guessCategory = (note: string, fallbackCatId: string): string => {
    const low = note.toLowerCase();
    for (const sub of subcategories) {
      if (sub.name.length >= 3 && low.includes(sub.name.toLowerCase())) {
        return sub.category_id;
      }
    }
    for (const cat of activeCategories) {
      if (cat.name.length >= 3 && low.includes(cat.name.toLowerCase())) {
        return cat.id;
      }
    }
    return fallbackCatId;
  };

  const parseCsvContent = (text: string, onlyNegFlag: boolean, fallbackCat: string) => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      setRows([]);
      return;
    }

    const firstLine = lines[0];
    const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
    const headers = splitCsvLine(firstLine, sep).map((h) => h.toLowerCase());

    const dateIdx = headers.findIndex((h) =>
      ['data', 'date', 'giorno', 'data operazione', 'data valuta', 'started date', 'completed date'].some((k) =>
        h.includes(k),
      ),
    );
    const amountIdx = headers.findIndex((h) =>
      ['importo', 'amount', 'uscite', 'addebito', 'valore', 'spesa', 'eur'].some((k) =>
        h.includes(k),
      ),
    );
    const noteIdx = headers.findIndex((h) =>
      ['descrizione', 'description', 'causale', 'note', 'merchant', 'esercente', 'dettagli'].some((k) =>
        h.includes(k),
      ),
    );

    const dIdx = dateIdx >= 0 ? dateIdx : 0;
    const aIdx = amountIdx >= 0 ? amountIdx : Math.min(1, headers.length - 1);
    const nIdx = noteIdx >= 0 ? noteIdx : Math.min(2, headers.length - 1);

    const parsed: ParsedCsvRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i], sep);
      const dateStr = parseFlexibleDate(cols[dIdx] ?? '');
      const rawAmt = parseFlexibleAmount(cols[aIdx] ?? '');
      if (!dateStr || rawAmt === null || rawAmt === 0) continue;
      if (onlyNegFlag && rawAmt > 0) continue;
      const absAmt = Math.abs(rawAmt);
      const note = (cols[nIdx] ?? '').slice(0, 120);
      parsed.push({
        id: `csv-${i}-${dateStr}`,
        date: dateStr,
        amount: Number(absAmt.toFixed(2)),
        notes: note,
        categoryId: guessCategory(note, fallbackCat || activeCategories[0]?.id || ''),
        selected: true,
      });
    }
    setRows(parsed);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    parseCsvContent(text, onlyNegative, defaultCatId || activeCategories[0]?.id || '');
  };

  const selectedRows = rows.filter((r) => r.selected && r.categoryId);
  const selectedSum = selectedRows.reduce((a, r) => a + r.amount, 0);

  const handleImport = async () => {
    if (!userId || selectedRows.length === 0) return;
    setImporting(true);
    try {
      const payload = selectedRows.map((r) => ({
        user_id: userId,
        expense_date: r.date,
        category_id: r.categoryId,
        subcategory_id: null,
        payment_method_id: defaultPaymentMethodId,
        amount: r.amount,
        notes: r.notes || null,
      }));
      const { error } = await supabase.from('expenses').insert(payload);
      if (error) throw error;
      await reloadAll();
      toast({
        message: `Importate ${selectedRows.length} spese (${formatEur(selectedSum)})!`,
        type: 'success',
      });
      onClose();
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : 'Errore importazione CSV',
        type: 'error',
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="lg-popover lg-animate-sheet w-full sm:max-w-3xl max-h-[88vh] flex flex-col rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[#30D158]" />
              Importa Spese da CSV (Estratto Conto)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Compatibile con file CSV di Revolut, Fineco, Intesa, Trade Republic o fogli Excel salvati in CSV
            </p>
          </div>
          <button type="button" onClick={onClose} className="lg-modal-close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">1. Carica file CSV</label>
            <label className="lg-btn lg-btn-secondary w-full h-9 px-3 text-xs cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Scegli file (.csv)
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">2. Categoria di default</label>
            <LiquidSelect
              value={defaultCatId || activeCategories[0]?.id || ''}
              onChange={(val) => {
                setDefaultCatId(val);
                if (rawText) parseCsvContent(rawText, onlyNegative, val);
              }}
              size="xs"
              options={activeCategories.map((c) => ({
                value: c.id,
                label: c.name,
                color: c.color,
              }))}
            />
          </div>
          <div>
            <button
              type="button"
              onClick={() => {
                const next = !onlyNegative;
                setOnlyNegative(next);
                if (rawText) parseCsvContent(rawText, next, defaultCatId);
              }}
              className={`w-full h-9 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                onlyNegative
                  ? 'bg-[#30D158]/15 border-[#30D158]/35 text-[#30D158]'
                  : 'bg-white/[0.04] border-white/[0.1] text-zinc-300'
              }`}
            >
              {onlyNegative ? '✓ Solo addebiti negativi' : 'Includi anche importi positivi'}
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
          {rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 py-10 px-4 text-center text-xs text-zinc-400 space-y-1">
              <div>Carica un file CSV con colonne Data, Importo e Descrizione.</div>
              <div className="text-[11px] text-zinc-500">
                Se il tuo CSV ha solo spese con segno positivo, disattiva &ldquo;Solo addebiti negativi&rdquo;.
              </div>
            </div>
          ) : (
            rows.map((r) => (
              <div
                key={r.id}
                className={`lg-card-nested p-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs transition ${
                  r.selected ? '' : 'opacity-45'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={r.selected}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, selected: e.target.checked } : x)),
                      )
                    }
                    className="accent-[#30D158] cursor-pointer shrink-0"
                  />
                  <span className="lg-num text-zinc-400 shrink-0">{r.date}</span>
                  <span className="text-zinc-100 truncate">{r.notes || '(Senza descrizione)'}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <LiquidSelect
                    value={r.categoryId}
                    onChange={(val) =>
                      setRows((prev) =>
                        prev.map((x) => (x.id === r.id ? { ...x, categoryId: val } : x)),
                      )
                    }
                    size="xs"
                    alignMenu="right"
                    className="w-36"
                    options={activeCategories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      color: c.color,
                    }))}
                  />
                  <span className="lg-num font-semibold text-white w-20 text-right">
                    {formatEur(r.amount)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
          <div className="text-xs text-zinc-400">
            Selezionate: <strong className="text-white lg-num">{selectedRows.length}</strong> spese •{' '}
            <strong className="text-[#30D158] lg-num">{formatEur(selectedSum)}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="lg-btn lg-btn-secondary h-9 px-3.5 text-xs"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={importing || selectedRows.length === 0}
              onClick={handleImport}
              className="lg-btn lg-btn-primary h-9 px-4 text-xs disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {importing ? 'Importazione...' : `Importa ${selectedRows.length} Spese`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
