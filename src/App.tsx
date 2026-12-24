import React, { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { SettingsProvider } from '@/core/settings';
import { UserscriptProvider } from '@/core/userscript';
import { Layout } from '@/components/Layout';
import { Button } from '@/components/ui/button';

const HomePage = lazy(() => import('@/features/home/HomePage').then((m) => ({ default: m.HomePage })));
const SearchPage = lazy(() => import('@/features/search/SearchPage').then((m) => ({ default: m.SearchPage })));
const DetailsPage = lazy(() => import('@/features/details/DetailsPage').then((m) => ({ default: m.DetailsPage })));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const BtPage = lazy(() => import('@/features/bt/BtPage').then((m) => ({ default: m.BtPage })));

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : '未知错误' };
  }

  componentDidCatch(error: unknown) {
    console.error('[Neko-Ani] 页面渲染出错:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center p-6">
          <div className="max-w-md space-y-4 rounded-lg border border-border bg-card p-6 text-center">
            <h1 className="text-lg font-semibold">页面出了点问题</h1>
            <p className="text-sm text-muted-foreground">{this.state.message}</p>
            <Button onClick={() => window.location.reload()}>刷新页面</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const App: React.FC = () => {
  return (
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <SettingsProvider>
          <UserscriptProvider>
            <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Routes>
                <Route element={<Layout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/search" element={<SearchPage />} />
                  <Route path="/subject/:id" element={<DetailsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/bt" element={<BtPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </UserscriptProvider>
        </SettingsProvider>
      </MotionConfig>
    </AppErrorBoundary>
  );
};

export default App;
