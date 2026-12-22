import React, { Suspense } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Home, Search, Settings, Tv } from 'lucide-react';
import { useSettings } from '@/core/settings';
import { useUserscript } from '@/core/userscript';
import { UserscriptBanner } from './UserscriptBanner';
import { LoadingState } from './States';

const NAV_ITEMS = [
  { to: '/', label: '首页', icon: Home },
  { to: '/search', label: '搜索', icon: Search },
  { to: '/settings', label: '设置', icon: Settings },
] as const;

function isActivePath(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/' || pathname.startsWith('/subject/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

const NavItem: React.FC<{
  to: string;
  label: string;
  icon: React.ComponentType<{ size?: number | string; 'aria-hidden'?: boolean }>;
  active: boolean;
  desktop?: boolean;
}> = ({ to, label, icon: Icon, active, desktop }) => (
  <Link
    to={to}
    aria-current={active ? 'page' : undefined}
    className={`group flex flex-col items-center justify-center gap-1 rounded-2xl p-2 transition-colors ${
      desktop ? 'w-full' : 'flex-1'
    }`}
  >
    <span
      className={`flex items-center justify-center rounded-full px-5 py-1 transition-colors ${
        active
          ? 'bg-accent text-accent-foreground'
          : 'text-muted group-hover:bg-default group-hover:text-foreground'
      }`}
    >
      <Icon size={22} aria-hidden />
    </span>
    <span className={`text-[11px] font-medium ${active ? 'text-foreground' : 'text-muted'}`}>
      {label}
    </span>
  </Link>
);

export const Layout: React.FC = () => {
  const location = useLocation();
  const { settings } = useSettings();
  const { status } = useUserscript();
  const hasToken = !!settings.bangumiToken.trim();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* 桌面端导航栏 */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-20 flex-col items-center border-r border-border bg-surface py-6 md:flex">
        <Link to="/" aria-label="Neko-Ani 首页" className="mb-6">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground shadow-lg">
            <Tv size={24} aria-hidden />
          </span>
        </Link>
        <nav className="flex w-full flex-col gap-2 px-2" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <NavItem
              key={item.to}
              to={item.to}
              label={item.label}
              icon={item.icon}
              active={isActivePath(location.pathname, item.to)}
              desktop
            />
          ))}
        </nav>
        <div className="mt-auto flex flex-col items-center gap-3">
          {!hasToken && (
            <Link
              to="/settings"
              title="尚未配置 Bangumi Token"
              className="h-2.5 w-2.5 rounded-full bg-danger"
            />
          )}
          <span
            title={status === 'ready' ? '油猴脚本已就绪' : '油猴脚本未就绪'}
            className={`h-2.5 w-2.5 rounded-full ${
              status === 'ready' ? 'bg-success' : 'bg-warning'
            }`}
          />
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col md:pl-20">
        <UserscriptBanner />

        {/* 移动端顶栏 */}
        <header className="flex items-center justify-between px-4 py-3 md:hidden">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <Tv size={18} aria-hidden />
            </span>
            <span className="text-lg font-bold tracking-tight">Neko-Ani</span>
          </Link>
          {!hasToken && (
            <Link
              to="/settings"
              className="rounded-full bg-danger-soft px-3 py-1 text-xs text-danger-soft-foreground"
            >
              需要配置
            </Link>
          )}
        </header>

        <main className="min-w-0 flex-1 px-4 pb-28 pt-2 md:px-8 md:pb-10 md:pt-6">
          <Suspense fallback={<LoadingState label="加载页面..." />}>
            <div key={location.pathname} className="animate-page-in">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>

      {/* 移动端底部导航 */}
      <nav
        aria-label="主导航"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border bg-surface/95 px-2 py-1 shadow-lg backdrop-blur md:hidden"
      >
        {NAV_ITEMS.map((item) => (
          <NavItem
            key={item.to}
            to={item.to}
            label={item.label}
            icon={item.icon}
            active={isActivePath(location.pathname, item.to)}
          />
        ))}
      </nav>
    </div>
  );
};
