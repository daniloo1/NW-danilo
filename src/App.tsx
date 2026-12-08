import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ExpensesPage = lazy(() =>
  import('./pages/ExpensesPage').then((m) => ({ default: m.ExpensesPage })),
);
const ExpenseAnalysisPage = lazy(() =>
  import('./pages/ExpenseAnalysisPage').then((m) => ({ default: m.ExpenseAnalysisPage })),
);
const PortfolioPage = lazy(() =>
  import('./pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })),
);
const StrategyPage = lazy(() =>
  import('./pages/StrategyPage').then((m) => ({ default: m.StrategyPage })),
);
const IncomePage = lazy(() =>
  import('./pages/IncomePage').then((m) => ({ default: m.IncomePage })),
);
const SnapshotsPage = lazy(() =>
  import('./pages/SnapshotsPage').then((m) => ({ default: m.SnapshotsPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function AppRoutes() {
  const { userId, loading } = useFinance();

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--lg-bg-canvas)] flex items-center justify-center text-zinc-400 text-sm">
        Caricamento patrimonio...
      </div>
    );
  }

  if (!userId) {
    return <LoginPage />;
  }

  return (
    <Layout>
      <Suspense
        fallback={
          <div className="py-16 text-center text-sm text-zinc-400">
            Caricamento sezione...
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/spese" element={<ExpensesPage />} />
          <Route path="/analisi" element={<ExpenseAnalysisPage />} />
          <Route path="/portafoglio" element={<PortfolioPage />} />
          <Route path="/strategia" element={<StrategyPage />} />
          <Route path="/entrate" element={<IncomePage />} />
          <Route path="/storico" element={<SnapshotsPage />} />
          <Route path="/impostazioni" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export function App() {
  return (
    <HashRouter>
      <FeedbackProvider>
        <FinanceProvider>
          <AppRoutes />
        </FinanceProvider>
      </FeedbackProvider>
    </HashRouter>
  );
}

export default App;
