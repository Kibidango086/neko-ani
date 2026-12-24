import React, { Suspense } from 'react';
import { Link, useLocation, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Home, Search, Settings, Tv } from 'lucide-react';
import { useSettings } from '@/core/settings';
import { useUserscript } from '@/core/userscript';
import { UserscriptBanner } from './UserscriptBanner';
import { LoadingState } from './States';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: '首页', icon: Home },
  { to: '/search', label: '搜索', icon: Search },
  { to: '/settings', label: '设置', icon: Settings },
] as const;

function isActivePath(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/' || pathname.startsWith('/subject/');
  return pathname === to || pathname.startsWith(`${to}/`);
}

const RailItem: React.FC<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}> = ({ to, label, icon: Icon, active }) => (
  <Link
    to={to}
    aria-current={active ? 'page' : undefined}
    className={cn(
      'relative flex w-full flex-col items-center gap-1 rounded-md py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
      active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
    )}
  >
    {active && (
      <motion.span
        layoutId="rail-active"
        className="absolute inset-0 rounded-md bg-secondary"
        transition={{ type: 'spring', bounce: 0.1, duration: 0.35 }}
      />
    )}
    <Icon className="relative z-10 size-5" aria-hidden />
    <span className="relative z-10">{label}</span>
  </Link>
);

const MobileNavItem: React.FC<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}> = ({ to, label, icon: Icon, active }) => (
  <Link
    to={to}
    aria-current={active ? 'page' : undefined}
    className={cn(
      'relative flex flex-1 flex-col items-center gap-0.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
      active ? 'text-foreground' : 'text-muted-foreground',
    )}
  >
    {active && (
      <motion.span
        layoutId="mobile-nav-active"
        className="absolute inset-0 rounded-md bg-secondary"
        transition={{ type: 'spring', bounce: 0.1, duration: 0.35 }}
      />
    )}
    <Icon className="relative z-10 size-5" aria-hidden />
    <span className="relative z-10">{label}</span>
  </Link>
);

export const Layout: React.FC = () => {
  const location = useLocation();
  const outlet = useOutlet();
  const reduceMotion = useReducedMotion();
  const { settings } = useSettings();
  const { status } = useUserscript();
  const hasToken = !!settings.bangumiToken.trim();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* 桌面端导航栏 */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-16 flex-col items-center border-r border-border bg-background py-5 md:flex">
        <Link
          to="/"
          aria-label="Neko-Ani 首页"
          className="mb-5 rounded-md text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <Tv className="size-6" aria-hidden />
        </Link>
        <nav className="flex w-full flex-col gap-1 px-2" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <RailItem
              key={item.to}
              to={item.to}
              label={item.label}
              icon={item.icon}
              active={isActivePath(location.pathname, item.to)}
            />
          ))}
        </nav>
        <div className="mt-auto flex flex-col items-center gap-1 px-2 text-center text-[10px] leading-tight text-muted-foreground">
          {!hasToken && (
            <Link to="/settings" className="hover:text-foreground">
              配置 Token
            </Link>
          )}
          {status !== 'ready' && (
            <Link to="/settings" className="hover:text-foreground">
              脚本未就绪
            </Link>
          )}
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col md:pl-16">
        <UserscriptBanner />

        {/* 移动端顶栏 */}
        <header className="flex items-center justify-between px-4 py-3 md:hidden">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <Tv className="size-5 text-primary" aria-hidden />
            <span className="text-base font-semibold tracking-tight">Neko-Ani</span>
          </Link>
          {!hasToken && (
            <Link to="/settings" className="text-xs text-primary hover:underline">
              配置 Token
            </Link>
          )}
        </header>

        <main className="min-w-0 flex-1 px-4 pb-24 pt-3 md:px-8 md:pb-10 md:pt-8">
          <Suspense fallback={<LoadingState label="加载页面..." />}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={location.pathname}
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                {outlet}
              </motion.div>
            </AnimatePresence>
          </Suspense>
        </main>
      </div>

      {/* 移动端底部导航 */}
      <nav
        aria-label="主导航"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 flex items-center gap-1 border-t border-border bg-background px-3 pt-1.5 md:hidden"
      >
        {NAV_ITEMS.map((item) => (
          <MobileNavItem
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
