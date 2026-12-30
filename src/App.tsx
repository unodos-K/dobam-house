import { useYear } from './store/useStore';
import { lazy, Suspense, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import BottomNav from './components/BottomNav';
import LoadingSpinner from './components/LoadingSpinner';
import DataLoadError from './components/DataLoadError';
import HistoryPage from './pages/HistoryPage';
import IncomePage from './pages/IncomePage';
import ExpensePage from './pages/ExpensePage';
import TransactionsPage from './pages/TransactionsPage';
import AuthPage from './pages/AuthPage';

// Keep the chart bundle off the initial dashboard and entry paths.
const BudgetPage = lazy(() => import('./pages/BudgetPage').catch(() => ({
  default: () => <DataLoadError onRetry={() => window.location.reload()} isRetrying={false} />
})));

function App() {
  const year = useYear(state => state.year);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const auth = localStorage.getItem('isAuthenticated');
    if (auth === 'true') {
      setIsAuthenticated(true);
    }
    setLoading(false);
  }, []);

  if (loading) return null;

  // 인증 전이면 AuthPage만 보여줌
  if (!isAuthenticated) {
    return <AuthPage onLogin={() => setIsAuthenticated(true)} />;
  }

  // 인증 완료 후 메인 앱 렌더링
  return (
    <Router>
      <div className="app-shell">
        <Routes key={year}>
          <Route path="/" element={<Navigate to="/history" replace />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/budget" element={<Suspense fallback={<LoadingSpinner />}><BudgetPage /></Suspense>} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/input-income" element={<IncomePage />} />
          <Route path="/input-expense" element={<ExpensePage />} />
          {/* 알 수 없는 경로는 기본 화면으로 리다이렉트 */}
          <Route path="*" element={<Navigate to="/history" replace />} />
        </Routes>
      </div>
      <BottomNav />
    </Router>
  );
}

export default App;
