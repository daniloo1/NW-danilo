import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  CalendarClock,
  Compass,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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
  { to: '/strategia', label: 'Strategia & Simulatore', icon: Compass },
  { to: '/entrate', label: 'Stipendi & Entrate', icon: Wallet },
  { to: '/storico', label: 'Storico NW', icon: CalendarClock },
  { to: '/impostazioni', label: 'Impostazioni', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { handleRefreshPrices, refreshingPrices, lastPriceUpdate, signOut } = useFinance();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem('nw-sidebar-collapsed') === '1',
  );
  const [privacyMode, setPrivacyMode] = useState<boolean>(
    () => localStorage.getItem('nw-privacy') === '1',
  );
  const [quickExpOpen, setQuickExpOpen] = useState(false);
  const [priceToast, setPriceToast] = useState<string | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    document.documentElement.setAttribute('data-privacy', privacyMode ? 'true' : 'false');
    localStorage.setItem('nw-privacy', privacyMode ? '1' : '0');
  }, [privacyMode]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('nw-sidebar-collapsed', next ? '1' : '0');
      return next;
    });
  };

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
    <div className="min-h-screen text-zinc-100 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 lg-sidebar border-r backdrop-blur-xl z-30 transition-all duration-200 ${
          sidebarCollapsed ? 'md:w-20' : 'md:w-64'
        }`}
      >
        <div
          className={`border-b border-white/[0.08] flex items-center ${
            sidebarCollapsed ? 'flex-col gap-2.5 p-3' : 'justify-between p-4'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center font-bold border"
              style={{
                backgroundColor: 'var(--lg-accent-soft)',
                borderColor: 'var(--lg-accent-border)',
                color: 'var(--lg-accent-text)',
              }}
            >
              NW
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-bold text-white leading-tight truncate">NW Danilo</div>
                <div className="text-[11px] text-zinc-400 truncate">Personal Finance Hub</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Espandi menu' : 'Comprimi menu'}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={sidebarCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center ${
                    sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                  } py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'lg-nav-active'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] border border-transparent'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setQuickExpOpen(true)}
            title="Inserisci Spesa Rapida"
            className="lg-btn lg-btn-primary w-full px-3 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            {!sidebarCollapsed && <span>Spesa Rapida</span>}
          </button>
          <button
            type="button"
            onClick={() => setPrivacyMode((p) => !p)}
            title={privacyMode ? 'Mostra importi' : 'Modalità Privacy (nascondi importi)'}
            className="lg-btn lg-btn-secondary w-full px-3 py-2 text-xs"
          >
            {privacyMode ? (
              <EyeOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            ) : (
              <Eye className="h-3.5 w-3.5 shrink-0" />
            )}
            {!sidebarCollapsed && <span>{privacyMode ? 'Importi Nascosti' : 'Modalità Privacy'}</span>}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshingPrices}
            title="Aggiorna Prezzi Live"
            className="lg-btn lg-btn-emerald w-full px-3 py-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${refreshingPrices ? 'animate-spin' : ''}`} />
            {!sidebarCollapsed && (refreshingPrices ? 'Aggiornamento...' : 'Aggiorna Prezzi Live')}
          </button>
          {!sidebarCollapsed && lastPriceUpdate && (
            <div className="text-[11px] text-zinc-500 text-center">
              Prezzi: {new Date(lastPriceUpdate).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            title="Blocca / Esci"
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!sidebarCollapsed && <span>Blocca / Esci</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Header — iOS PWA Safe Area Aware */}
      <header className="md:hidden sticky top-0 z-40 lg-sidebar backdrop-blur-xl border-b px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="h-8 w-8 rounded-lg flex items-center justify-center font-bold text-xs border"
            style={{
              backgroundColor: 'var(--lg-accent-soft)',
              borderColor: 'var(--lg-accent-border)',
              color: 'var(--lg-accent-text)',
            }}
          >
            NW
          </div>
          <span className="font-bold text-white">NW Danilo</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPrivacyMode((p) => !p)}
            className={`p-2 rounded-xl border transition cursor-pointer ${
              privacyMode
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-white/5 text-zinc-300 border-white/10'
            }`}
            title={privacyMode ? 'Mostra importi' : 'Nascondi importi'}
          >
            {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshingPrices}
            className="p-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 cursor-pointer"
            title="Aggiorna Prezzi Live"
          >
            <RefreshCw className={`h-4 w-4 ${refreshingPrices ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-xl bg-white/10 text-zinc-200 border border-white/10 cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Nav Drawer — Safe Area Aware */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-30 lg-sidebar backdrop-blur-2xl px-4 pt-[calc(env(safe-area-inset-top)+4.75rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)] flex flex-col justify-between overflow-y-auto lg-animate-pop">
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
                      isActive ? 'lg-nav-active' : 'text-zinc-300'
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
      <main
        className={`flex-1 min-w-0 w-full transition-all duration-200 ${
          sidebarCollapsed ? 'md:pl-20' : 'md:pl-64'
        }`}
      >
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

      {/* Mobile Bottom Navigation Bar (iOS style) + Quick Add */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 lg-sidebar backdrop-blur-xl border-t px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-white' : 'text-zinc-500'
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
              isActive ? 'text-white' : 'text-zinc-500'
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
          className="lg-btn-primary -mt-5 h-12 w-12 !rounded-full flex items-center justify-center border-4 border-[var(--lg-bg-canvas)] cursor-pointer shadow-lg shadow-black/50"
        >
          <Plus className="h-6 w-6" />
        </button>
        <NavLink
          to="/portafoglio"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-white' : 'text-zinc-500'
            }`
          }
        >
          <Briefcase className="h-5 w-5" />
          <span>Asset</span>
        </NavLink>
        <NavLink
          to="/strategia"
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium ${
              isActive ? 'text-white' : 'text-zinc-500'
            }`
          }
        >
          <Compass className="h-5 w-5" />
          <span>Strategia</span>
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
