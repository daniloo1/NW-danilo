import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';

export interface ToastOptions {
  message: string;
  type?: 'success' | 'error' | 'info';
  undoLabel?: string;
  onUndo?: () => Promise<void> | void;
  durationMs?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  type: 'success' | 'error' | 'info';
  undoing?: boolean;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ActiveConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

interface FeedbackContextValue {
  toast: (opts: ToastOptions | string) => void;
  confirmDialog: (opts: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | undefined>(undefined);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ActiveConfirm | null>(null);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastOptions | string) => {
      const opts: ToastOptions = typeof input === 'string' ? { message: input } : input;
      const id = nextIdRef.current++;
      const duration = opts.durationMs ?? (opts.onUndo ? 6000 : 3600);
      const item: ToastItem = {
        ...opts,
        id,
        type: opts.type ?? 'success',
      };
      setToasts((prev) => [...prev.slice(-2), item]);
      const timer = setTimeout(() => {
        dismissToast(id);
      }, duration);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const handleUndoClick = async (item: ToastItem) => {
    if (!item.onUndo || item.undoing) return;
    const t = timersRef.current.get(item.id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(item.id);
    }
    setToasts((prev) => prev.map((x) => (x.id === item.id ? { ...x, undoing: true } : x)));
    try {
      await item.onUndo();
      dismissToast(item.id);
      toast({ message: 'Elemento ripristinato', type: 'info', durationMs: 2500 });
    } catch {
      dismissToast(item.id);
      toast({ message: 'Impossibile ripristinare l’elemento', type: 'error' });
    }
  };

  const confirmDialog = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({ ...opts, resolve });
    });
  }, []);

  const closeConfirm = useCallback((result: boolean) => {
    setConfirmState((prev) => {
      if (prev) prev.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmState, closeConfirm]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  return (
    <FeedbackContext.Provider value={{ toast, confirmDialog }}>
      {children}

      {/* Apple Obsidian Confirm Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => closeConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-animate-pop w-full max-w-sm rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-white">{confirmState.title}</h3>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {confirmState.message}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => closeConfirm(false)}
                className="lg-btn lg-btn-secondary h-9 px-4 text-xs sm:text-sm"
              >
                {confirmState.cancelLabel ?? 'Annulla'}
              </button>
              <button
                type="button"
                onClick={() => closeConfirm(true)}
                className={`lg-btn h-9 px-4 text-xs sm:text-sm ${
                  confirmState.destructive
                    ? 'bg-[#FF453A] hover:bg-[#ff5a51] text-white'
                    : 'lg-btn-primary'
                }`}
              >
                {confirmState.confirmLabel ?? (confirmState.destructive ? 'Elimina' : 'Conferma')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Non-Invasive Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed z-[65] left-3 right-3 sm:left-auto sm:right-6 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] md:bottom-20 flex flex-col items-stretch sm:items-end gap-2 pointer-events-none">
          {toasts.map((item) => (
            <div
              key={item.id}
              className="lg-popover lg-animate-pop pointer-events-auto rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 sm:min-w-[280px] sm:max-w-md"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {item.type === 'success' && (
                  <CheckCircle2 className="h-4 w-4 text-[#30D158] shrink-0" />
                )}
                {item.type === 'error' && (
                  <AlertCircle className="h-4 w-4 text-[#FF453A] shrink-0" />
                )}
                {item.type === 'info' && (
                  <Info className="h-4 w-4 text-zinc-300 shrink-0" />
                )}
                <span className="text-xs sm:text-sm text-zinc-100 leading-snug">
                  {item.message}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.onUndo && (
                  <button
                    type="button"
                    disabled={item.undoing}
                    onClick={() => handleUndoClick(item)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {item.undoing ? '...' : item.undoLabel ?? 'Annulla'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                  aria-label="Chiudi notifica"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used within FeedbackProvider');
  return ctx;
}
