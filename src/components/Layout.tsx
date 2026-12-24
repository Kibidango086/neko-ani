import React, { Suspense, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  FlaskConical,
  Home,
  ListVideo,
  Menu,
  Search,
  Settings,
  Tv,
  X,
} from 'lucide-react';
import { useSettings } from '@/core/settings';
import { UserscriptBanner } from './UserscriptBanner';
import { LoadingState } from './States';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: '首页', icon: Home, match: 'home' },
  { to: '/?tab=collection', label: '我的追番', icon: ListVideo, match: 'collection' },
  { to: '/search', label: '搜索', icon: Search, match: 'search' },
  { to: '/bt', label: 'BT 实验', icon: FlaskConical, match: 'bt' },
  { to: '/settings', label: '设置', icon: Settings, match: 'settings' },
] as const;

const MOBILE_NAV = [
  { to: '/', label: '首页', icon: Home, match: 'home' },
  { to: '/?tab=collection', label: '追番', icon: ListVideo, match: 'collection' },
  { to: '/bt', label: 'BT', icon: FlaskConical, match: 'bt' },
  { to: '/settings', label: '设置', icon: Settings, match: 'settings' },
] as const;

function activeMatch(pathname: string, search: string, match: string): boolean {
  const tab = new URLSearchParams(search).get('tab');
  if (match === 'home') {
    return (pathname === '/' || pathname.startsWith('/subject/')) && tab !== 'collection';
  }
  if (match === 'collection') return pathname === '/' && tab === 'collection';
  if (match === 'search') return pathname.startsWith('/search');
  if (match === 'bt') return pathname.startsWith('/bt');
  if (match === 'settings') return pathname.startsWith('/settings');
  return false;
}

const SidebarLink: React.FC<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  badge?: string;
  onNavigate?: () => void;
}> = ({ to, label, icon: Icon, active, badge, onNavigate }) => (
  <Link
    to={to}
    onClick={onNavigate}
    aria-current={active ? 'page' : undefined}
    className={cn(
      'relative flex h-10 items-center gap-4 rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
      active ? 'text-secondary-foreground' : 'text-foreground hover:bg-surface-container-high',
    )}
  >
    {active && (
      <motion.span
        layoutId="sidebar-active"
        className="absolute inset-0 rounded-full bg-secondary"
        transition={{ type: 'spring', bounce: 0.1, duration: 0.35 }}
      />
    )}
    <Icon className="relative z-10 size-5 shrink-0" aria-hidden />
    <span className="relative z-10 truncate">{label}</span>
    {badge && (
      <span className="relative z-10 ml-auto rounded-md bg-tertiary-container px-1.5 py-0.5 text-[10px] font-medium text-tertiary-container-foreground">
        {badge}
      </span>
    )}
  </Link>
);

const SidebarContent: React.FC<{
  pathname: string;
  search: string;
  onNavigate?: () => void;
}> = ({ pathname, search, onNavigate }) => (
  <nav className="space-y-4" aria-label="主导航">
    <div className="space-y-1">
      {NAV_ITEMS.slice(0, 3).map((item) => (
        <SidebarLink
          key={item.to}
          to={item.to}
          label={item.label}
          icon={item.icon}
          active={activeMatch(pathname, search, item.match)}
          badge={item.match === 'bt' ? '实验' : undefined}
          onNavigate={onNavigate}
        />
      ))}
    </div>
    <div className="space-y-1 border-t border-outline-variant/40 pt-3">
      {NAV_ITEMS.slice(3).map((item) => (
        <SidebarLink
          key={item.to}
          to={item.to}
          label={item.label}
          icon={item.icon}
          active={activeMatch(pathname, search, item.match)}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  </nav>
);

export const Layout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const reduceMotion = useReducedMotion();
  const { settings } = useSettings();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');

  const searchParam = location.pathname.startsWith('/search')
    ? (new URLSearchParams(location.search).get('q') ?? '')
    : '';
  useEffect(() => {
    setQuery(searchParam);
  }, [searchParam]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const keyword = query.trim();
    if (!keyword) return;
    navigate(`/search?q=${encodeURIComponent(keyword)}`);
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* 顶部应用栏 */}
      <header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center gap-2 border-b border-outline-variant/40 bg-background px-2 md:gap-4 md:px-4">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="md:hidden"
            aria-label="打开导航菜单"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu aria-hidden />
          </Button>
          <Link
            to="/"
            className="flex items-center gap-2 rounded-md px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <Tv className="size-6 text-primary" aria-hidden />
            <span className="text-lg font-semibold tracking-tight">Neko-Ani</span>
          </Link>
        </div>

        <form
          onSubmit={submitSearch}
          role="search"
          className="mx-auto hidden w-full max-w-xl items-center md:flex"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索番剧"
              aria-label="搜索番剧"
              autoComplete="off"
              className="h-10 rounded-l-full rounded-r-none border-outline-variant bg-surface-container-high pl-11 pr-4 focus-visible:ring-inset"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="h-10 rounded-l-none rounded-r-full border border-l-0 border-outline-variant px-5"
          >
            <Search aria-hidden />
            搜索
          </Button>
        </form>

        <div className="ml-auto flex items-center gap-1 md:gap-2">
          <Button
            asChild
            size="icon"
            variant="ghost"
            className="md:hidden"
            aria-label="搜索"
          >
            <Link to="/search">
              <Search aria-hidden />
            </Link>
          </Button>
          <Button asChild size="icon" variant="ghost" aria-label="BT 实验功能">
            <Link to="/bt">
              <FlaskConical aria-hidden />
            </Link>
          </Button>
          <Button asChild size="icon" variant="ghost" aria-label="设置">
            <Link to="/settings">
              <Settings aria-hidden />
            </Link>
          </Button>
          {!settings.bangumiToken.trim() && (
            <Button asChild size="sm" variant="secondary" className="hidden sm:inline-flex">
              <Link to="/settings">配置 Token</Link>
            </Button>
          )}
        </div>
      </header>

      {/* 桌面端侧栏 */}
      <aside className="fixed bottom-0 left-0 top-14 z-30 hidden w-56 overflow-y-auto bg-background px-3 py-4 md:block">
        <SidebarContent pathname={location.pathname} search={location.search} />
      </aside>

      {/* 移动端抽屉 */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              className="fixed inset-0 z-[60] bg-black/60 md:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-[70] w-64 overflow-y-auto bg-surface-container-low px-3 py-4 shadow-xl md:hidden"
              initial={reduceMotion ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              aria-label="导航菜单"
            >
              <div className="mb-4 flex items-center justify-between px-2">
                <span className="flex items-center gap-2 text-base font-semibold">
                  <Tv className="size-5 text-primary" aria-hidden />
                  Neko-Ani
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="关闭导航菜单"
                  onClick={() => setDrawerOpen(false)}
                >
                  <X aria-hidden />
                </Button>
              </div>
              <SidebarContent
                pathname={location.pathname}
                search={location.search}
                onNavigate={() => setDrawerOpen(false)}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-h-dvh min-w-0 flex-col pt-14 md:pl-56">
        <UserscriptBanner />

        <main className="min-w-0 flex-1 px-3 pb-24 pt-4 md:px-6 md:pb-10 md:pt-6">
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
        className="safe-bottom fixed inset-x-0 bottom-0 z-50 flex items-center justify-around border-t border-outline-variant/40 bg-background px-2 pt-1 md:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const active = activeMatch(location.pathname, location.search, item.match);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-1 flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                active ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              <span className="relative flex h-8 w-16 items-center justify-center">
                {active && (
                  <motion.span
                    layoutId="mobile-nav-pill"
                    className="absolute inset-0 rounded-full bg-secondary"
                    transition={{ type: 'spring', bounce: 0.1, duration: 0.35 }}
                  />
                )}
                <Icon className="relative z-10 size-5" aria-hidden />
              </span>
              <span className="relative z-10">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
