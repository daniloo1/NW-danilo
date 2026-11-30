import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  CalendarClock,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { QuickExpenseModal } from './QuickExpenseModal';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/spese', label: 'Spese & Ricorrenti', icon: Receipt },
  { to: '/analisi', label: 'Analisi Spese', icon: BarChart3 },
  { to: '/portafoglio', label: 'Portafoglio & PAC', icon: Briefcase },
  { to: '/entrate', label: 'Stipendi & Entrate', icon: Wallet },
  { to: '/storico', label: 'Storico NW', icon: CalendarClock },
  { to: '/impostazioni', label: 'Impostazioni', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { handleRefreshPrices, refreshingPrices, lastPriceUpdate, signOut } = useFinance();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickExpOpen, setQuickExpOpen] = useState(false);
  const [priceToast, setPriceToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setPriceToast(msg);
    setTimeout(() => setPriceToast(null), 4000);
  };

  const onRefresh = async () => {
    try {
      const res = await handleRefreshPrices();
      const msg =
        res.failed.length > 0
          ? `Aggiornati ${res.updated} asset (errori: ${res.failed.join(', ')})`
          : `Aggiornati ${res.updated} asset in tempo reale`;
      showToast(msg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Errore aggiornamento');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-900/70 border-r border-slate-800/80 backdrop-blur-xl z-30">
        <div className="p-5 border-b border-slate-800/80 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold">
            NW
          </div>
          <div>
            <div className="font-bold text-white leading-tight">NW Danilo</div>
            <div className="text-[11px] text-slate-400">Personal Finance Hub</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80 space-y-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshingPrices}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingPrices ? 'animate-spin' : ''}`} />
            {refreshingPrices ? 'Aggiornamento...' : 'Aggiorna Prezzi Live'}
          </button>
          {lastPriceUpdate && (
            <div className="text-[11px] text-slate-500 text-center">
              Prezzi: {new Date(lastPriceUpdate).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Blocca / Esci
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-40 bg-slate-900/90 backdrop-blur-lg border-b border-slate-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold text-xs">
            NW
          </div>
          <span className="font-bold text-white">NW Danilo</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshingPrices}
            className="p-2 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
            title="Aggiorna Prezzi Live"
          >
            <RefreshCw className={`h-4 w-4 ${refreshingPrices ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-lg bg-slate-800 text-slate-200"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 top-14 z-30 bg-slate-950/95 backdrop-blur-xl p-4 flex flex-col justify-between">
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-xl text-base font-medium ${
                      isActive
                        ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                        : 'text-slate-300'
                    }`
                  }
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-rose-500/10 text-rose-300 border border-rose-500/20 font-medium"
          >
            <LogOut className="h-4 w-4" />
            Blocca / Esci
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full md:pl-64">
        <div className="max-w-7xl mx-auto p-3.5 sm:p-4 md:p-8 pb-28 md:pb-12">
          {priceToast && (
            <div className="mb-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-sm text-emerald-200 flex items-center justify-between">
              <span>{priceToast}</span>
              <button onClick={() => setPriceToast(null)} className="text-emerald-300 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {children}
        </div>
      </main>

      {/* Desktop Quick Expense FAB */}
      <button
        type="button"
        onClick={() => setQuickExpOpen(true)}
        className="hidden md:inline-flex fixed bottom-6 right-6 z-40 items-center gap-2 rounded-full bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-3 text-sm font-semibold shadow-lg shadow-indigo-500/30 transition cursor-pointer"
        title="Inserisci Spesa Rapida"
      >
        <Plus className="h-4 w-4" />
        Spesa Rapida
      </button>

      {/* Mobile Bottom Navigation Bar + Quick Add */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 backdrop-blur-xl border-t border-slate-800 px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-indigo-400' : 'text-slate-400'
            }`
          }
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/spese"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-indigo-400' : 'text-slate-400'
            }`
          }
        >
          <Receipt className="h-5 w-5" />
          <span>Spese</span>
        </NavLink>
        <button
          type="button"
          onClick={() => setQuickExpOpen(true)}
          aria-label="Inserimento Spesa Rapido"
          className="-mt-5 h-12 w-12 rounded-full bg-indigo-500 hover:bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/40 border-4 border-slate-950 cursor-pointer"
        >
          <Plus className="h-6 w-6" />
        </button>
        <NavLink
          to="/analisi"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-indigo-400' : 'text-slate-400'
            }`
          }
        >
          <BarChart3 className="h-5 w-5" />
          <span>Analisi</span>
        </NavLink>
        <NavLink
          to="/portafoglio"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-indigo-400' : 'text-slate-400'
            }`
          }
        >
          <Briefcase className="h-5 w-5" />
          <span>Asset</span>
        </NavLink>
      </nav>

      <QuickExpenseModal
        open={quickExpOpen}
        onClose={() => setQuickExpOpen(false)}
        onSaved={(msg) => showToast(msg)}
      />
    </div>
  );
}
