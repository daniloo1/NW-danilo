import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ExpenseAnalysisPage } from './pages/ExpenseAnalysisPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { StrategyPage } from './pages/StrategyPage';
import { IncomePage } from './pages/IncomePage';
import { SnapshotsPage } from './pages/SnapshotsPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRoutes() {
  const { userId, loading } = useFinance();
  const location = useLocation();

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
      <ErrorBoundary key={location.pathname} scope="route">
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
      </ErrorBoundary>
    </Layout>
  );
}

export function App() {
  return (
    <ErrorBoundary scope="app">
      <HashRouter>
        <FeedbackProvider>
          <FinanceProvider>
            <AppRoutes />
          </FinanceProvider>
        </FeedbackProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}

export default App;
