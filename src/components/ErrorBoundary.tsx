import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: 'app' | 'route';
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkError: boolean;
}

function detectChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    msg,
  );
}

async function hardClearCachesAndReload() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {
    // ignore storage errors on private browsing
  }
  window.location.reload();
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const isChunkError = detectChunkError(error);
    const errorMessage = error instanceof Error ? error.message : String(error ?? 'Errore imprevisto');
    return { hasError: true, errorMessage, isChunkError };
  }

  componentDidCatch(error: unknown) {
    console.error('[NW Danilo ErrorBoundary]', error);
    // Automatic one-time recovery for stale PWA/chunk cache after a deploy
    if (detectChunkError(error)) {
      try {
        const key = 'nw_chunk_reload_at';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 15_000) {
          sessionStorage.setItem(key, String(Date.now()));
          void hardClearCachesAndReload();
        }
      } catch {
        // fallback to manual button
      }
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isRoute = this.props.scope === 'route';

    return (
      <div
        className={
          isRoute
            ? 'py-12 px-4 flex items-center justify-center'
            : 'min-h-screen bg-[var(--lg-bg-canvas)] text-zinc-100 p-6 flex items-center justify-center'
        }
      >
        <div className="lg-card max-w-md w-full p-6 space-y-4 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-white">
              {this.state.isChunkError
                ? 'Nuova versione disponibile'
                : 'Errore nel caricamento della pagina'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {this.state.isChunkError
                ? "L'app è stata aggiornata di recente. Ricarica per svuotare la cache e visualizzare subito questa sezione."
                : 'Si è verificato un problema imprevisto durante la visualizzazione di questa sezione.'}
            </p>
          </div>
          {this.state.errorMessage && (
            <div className="rounded-xl bg-black/40 border border-white/[0.08] px-3 py-2 text-[11px] text-zinc-400 font-mono break-words text-left">
              {this.state.errorMessage}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={() => void hardClearCachesAndReload()}
              className="lg-btn lg-btn-primary flex-1 py-2.5 px-4 text-xs justify-center"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Aggiorna e Ricarica
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '', isChunkError: false });
                window.location.hash = '#/';
              }}
              className="lg-btn lg-btn-secondary flex-1 py-2.5 px-4 text-xs justify-center"
            >
              <Home className="h-3.5 w-3.5" />
              Torna alla Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
