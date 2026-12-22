import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { USERSCRIPT_VERSION, isVersionAtLeast } from '@/shared/version';
import { getBridge } from './bridge';

export type UserscriptStatus = 'checking' | 'ready' | 'outdated' | 'missing';

interface UserscriptContextValue {
  status: UserscriptStatus;
  version: string | null;
  requiredVersion: string;
  isReady: boolean;
  check: () => void;
}

const UserscriptContext = createContext<UserscriptContextValue | null>(null);

export const UserscriptProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<UserscriptStatus>('checking');
  const [version, setVersion] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const check = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const apply = (bridge: NonNullable<ReturnType<typeof getBridge>>) => {
      if (cancelled) return;
      const current = bridge.version || '0.0';
      setVersion(current);
      setStatus(isVersionAtLeast(current, USERSCRIPT_VERSION) ? 'ready' : 'outdated');
    };

    function cleanup() {
      if (interval) clearInterval(interval);
      if (timeout) clearTimeout(timeout);
      window.removeEventListener('neko-ani-bridge-ready', onReady);
    }

    const onReady = () => {
      const bridge = getBridge();
      if (bridge) {
        cleanup();
        apply(bridge);
      }
    };

    const existing = getBridge();
    if (existing) {
      apply(existing);
      return;
    }

    setStatus('checking');
    setVersion(null);
    window.addEventListener('neko-ani-bridge-ready', onReady);

    let attempts = 0;
    interval = setInterval(() => {
      const bridge = getBridge();
      if (bridge) {
        cleanup();
        apply(bridge);
        return;
      }
      attempts++;
      if (attempts >= 12) {
        cleanup();
        if (!cancelled) setStatus('missing');
      }
    }, 200);

    timeout = setTimeout(() => {
      const bridge = getBridge();
      cleanup();
      if (bridge) apply(bridge);
      else if (!cancelled) setStatus('missing');
    }, 2600);

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [nonce]);

  // 从油猴安装页返回后自动重新检测
  useEffect(() => {
    const onFocus = () => {
      if (getBridge()) check();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [check]);

  const value = useMemo<UserscriptContextValue>(
    () => ({
      status,
      version,
      requiredVersion: USERSCRIPT_VERSION,
      isReady: status === 'ready',
      check,
    }),
    [status, version, check],
  );

  return <UserscriptContext.Provider value={value}>{children}</UserscriptContext.Provider>;
};

export function useUserscript(): UserscriptContextValue {
  const ctx = useContext(UserscriptContext);
  if (!ctx) throw new Error('useUserscript 必须在 UserscriptProvider 内使用');
  return ctx;
}
