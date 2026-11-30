import { useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { verifyPinLogin } from '../lib/supabase';

export function LoginPage() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitPin = async (code: string) => {
    if (code.length !== 6 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await verifyPinLogin(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN non valido');
      setPin('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigit = (d: string) => {
    if (submitting || pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setError(null);
    if (next.length === 6) {
      void submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (submitting) return;
    setPin((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900/90 border border-slate-800 p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mb-4">
            <Lock className="h-7 w-7 text-indigo-400" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">NW Danilo</h1>
          <p className="text-sm text-slate-400 mt-1">
            Inserisci il codice PIN a 6 cifre per sbloccare
          </p>
        </div>

        {/* 6 PIN dots */}
        <div className="flex justify-center gap-3 mb-6">
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const filled = i < pin.length;
            return (
              <div
                key={i}
                className={`h-4 w-4 rounded-full transition-all duration-150 ${
                  filled
                    ? 'bg-indigo-400 scale-110 shadow-[0_0_12px_rgba(129,140,248,0.6)]'
                    : 'bg-slate-800 border border-slate-700'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <div className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-center text-xs font-medium text-rose-300">
            {error}
          </div>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={submitting}
              onClick={() => handleDigit(digit)}
              className="h-14 rounded-2xl bg-slate-800/80 hover:bg-slate-700/80 active:scale-95 border border-slate-700/60 text-xl font-semibold text-white transition cursor-pointer disabled:opacity-50"
            >
              {digit}
            </button>
          ))}
          <div />
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-slate-800/80 hover:bg-slate-700/80 active:scale-95 border border-slate-700/60 text-xl font-semibold text-white transition cursor-pointer disabled:opacity-50"
          >
            0
          </button>
          <button
            type="button"
            disabled={submitting || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Cancella cifra"
            className="h-14 rounded-2xl bg-slate-800/40 hover:bg-slate-800 active:scale-95 border border-slate-800 flex items-center justify-center text-slate-300 transition cursor-pointer disabled:opacity-30"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Verifica crittografica lato server (Supabase RLS)</span>
        </div>
      </div>
    </div>
  );
}
