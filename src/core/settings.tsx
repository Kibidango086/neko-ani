import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { parseSourceSubscription } from '@/shared/source-schema';
import type { MediaSource } from '@/shared/types';
import { loadSettings, saveSettings } from './storage';
import type { Settings } from './settings-types';

interface SettingsContextValue {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  mediaSources: MediaSource[];
  sourceErrors: string[];
  sourceWarnings: string[];
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const parsed = useMemo(() => parseSourceSubscription(settings.sourcesJson), [settings.sourcesJson]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      updateSettings,
      mediaSources: parsed.sources,
      sourceErrors: parsed.errors,
      sourceWarnings: parsed.warnings,
    }),
    [settings, updateSettings, parsed],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings 必须在 SettingsProvider 内使用');
  return ctx;
}
