import { useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { verifyPinLogin } from '../lib/supabase';

export function LoginPage() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const submitPin = async (code: string) => {
    if (code.length !== 6 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await verifyPinLogin(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN non valido');
      setShakeKey((k) => k + 1);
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
    <div className="min-h-screen flex items-center justify-center px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="lg-card lg-animate-pop w-full max-w-xs sm:max-w-sm rounded-3xl p-7 sm:p-8">
        <div className="flex flex-col items-center text-center mb-7">
          <div
            className="h-12 w-12 rounded-2xl flex items-center justify-center mb-4 border"
            style={{
              backgroundColor: 'var(--lg-accent-soft)',
              borderColor: 'var(--lg-accent-border)',
            }}
          >
            <Lock className="h-5 w-5 text-[#0A84FF]" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-white">NW Danilo</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Inserisci il codice PIN per sbloccare
          </p>
        </div>

        {/* 6 PIN dots — iOS Lock Screen style */}
        <div
          key={shakeKey}
          className={`flex justify-center gap-3.5 mb-6 ${error ? 'lg-animate-shake' : ''}`}
        >
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const filled = i < pin.length;
            return (
              <div
                key={i}
                className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                  filled
                    ? 'bg-white scale-115 shadow-[0_0_12px_rgba(255,255,255,0.45)]'
                    : 'bg-transparent border border-zinc-600'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <div className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-center text-xs font-medium text-rose-300">
            {error}
          </div>
        )}

        {/* iOS Circular Liquid Glass Keypad */}
        <div className="grid grid-cols-3 gap-3.5 max-w-[248px] mx-auto">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={submitting}
              onClick={() => handleDigit(digit)}
              className="h-[66px] w-[66px] mx-auto rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:bg-white/[0.22] active:scale-90 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-2xl font-normal text-white transition-all duration-100 cursor-pointer disabled:opacity-40"
            >
              {digit}
            </button>
          ))}
          <div />
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDigit('0')}
            className="h-[66px] w-[66px] mx-auto rounded-full bg-white/[0.06] hover:bg-white/[0.12] active:bg-white/[0.22] active:scale-90 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-2xl font-normal text-white transition-all duration-100 cursor-pointer disabled:opacity-40"
          >
            0
          </button>
          <button
            type="button"
            disabled={submitting || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Cancella cifra"
            className="h-[66px] w-[66px] mx-auto rounded-full hover:bg-white/[0.06] active:scale-90 flex items-center justify-center text-zinc-400 hover:text-white transition-all duration-100 cursor-pointer disabled:opacity-25"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-7 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
          <ShieldCheck className="h-3.5 w-3.5 text-[#30D158]" />
          <span>Accesso crittografato lato server</span>
        </div>
      </div>
    </div>
  );
}
