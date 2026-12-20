import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useLanguage } from './shared/i18n/index.ts';
import { ThemeAppearance } from './shared/appearance/ThemeAppearance.tsx';
import { SessionProvider } from './shared/auth/AuthContext.tsx';
import { ProtectedRoute } from './shared/auth/ProtectedRoute.tsx';
import { AppShell } from './widgets/AppShell/AppShell.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { CalendarPage } from './pages/CalendarPage.tsx';
import { ClassifierPage } from './pages/ClassifierPage.tsx';
import { BudgetsPage } from './pages/BudgetsPage.tsx';
import { ReportPage } from './pages/ReportPage.tsx';
import { ExpenseRegister } from './pages/ExpenseRegister.tsx';
import { NewsPage } from './pages/NewsPage.tsx';
import { AssistantPage } from './pages/AssistantPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { MobilePage } from './pages/mobile/MobilePage.tsx';
import { LegacyAndroidUpdate } from './pages/mobile/LegacyAndroidUpdate.tsx';

export function App() {
  useLanguage();
  return (
    <BrowserRouter>
      <SessionProvider>
        <ThemeAppearance />
        {/\bMoneySaveAndroid\/1\b/.test(navigator.userAgent) && <LegacyAndroidUpdate />}
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/mobile/:screen?" element={<ProtectedRoute><MobilePage /></ProtectedRoute>} />

          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<CalendarPage />} />
            <Route path="classifier" element={<ClassifierPage />} />
            <Route path="budgets" element={<BudgetsPage />} />
            <Route path="report" element={<ReportPage />} />
            <Route path="expenses" element={<ExpenseRegister />} />
            <Route path="news" element={<NewsPage />} />
            <Route path="assistant" element={<AssistantPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
