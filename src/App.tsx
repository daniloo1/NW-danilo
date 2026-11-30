import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FinanceProvider, useFinance } from './context/FinanceContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ExpenseAnalysisPage } from './pages/ExpenseAnalysisPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { IncomePage } from './pages/IncomePage';
import { SnapshotsPage } from './pages/SnapshotsPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRoutes() {
  const { userId, loading } = useFinance();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Caricamento patrimonio...
      </div>
    );
  }

  if (!userId) {
    return <LoginPage />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/spese" element={<ExpensesPage />} />
        <Route path="/analisi" element={<ExpenseAnalysisPage />} />
        <Route path="/portafoglio" element={<PortfolioPage />} />
        <Route path="/entrate" element={<IncomePage />} />
        <Route path="/storico" element={<SnapshotsPage />} />
        <Route path="/impostazioni" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export function App() {
  return (
    <HashRouter>
      <FinanceProvider>
        <AppRoutes />
      </FinanceProvider>
    </HashRouter>
  );
}

export default App;
