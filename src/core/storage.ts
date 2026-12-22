import type { Settings } from './settings-types';
import { DEFAULT_SOURCE_JSON, SETTINGS_STORAGE_KEY, STORAGE_PREFIX } from './config';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

function getStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const DEFAULT_SETTINGS: Settings = {
  bangumiToken: '',
  browserlessKeys: [],
  sourcesJson: DEFAULT_SOURCE_JSON,
  autoSyncProgress: false,
};

export function readStoredJson<T>(key: string, fallback: T): T {
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStoredJson(key: string, value: unknown): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* 配额不足等情况忽略 */
  }
}

export function removeStored(key: string): void {
  try {
    getStorage()?.removeItem(STORAGE_PREFIX + key);
  } catch {
    /* ignore */
  }
}

function normalizeSettings(value: unknown): Settings {
  const obj = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    bangumiToken: typeof obj.bangumiToken === 'string' ? obj.bangumiToken : '',
    browserlessKeys: Array.isArray(obj.browserlessKeys)
      ? obj.browserlessKeys.filter((k): k is string => typeof k === 'string' && !!k.trim())
      : [],
    sourcesJson:
      typeof obj.sourcesJson === 'string' && obj.sourcesJson.trim()
        ? obj.sourcesJson
        : DEFAULT_SOURCE_JSON,
    autoSyncProgress: obj.autoSyncProgress === true,
  };
}

/** 从旧版本（bangumi_token / source_json / browserless_endpoints）迁移配置。 */
export function loadSettings(): Settings {
  const existing = readStoredJson<unknown>(SETTINGS_STORAGE_KEY, null);
  if (existing) return normalizeSettings(existing);

  const storage = getStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };

  const legacyToken = storage.getItem('bangumi_token') || '';
  const legacySources = storage.getItem('source_json') || '';
  let legacyKeys: string[] = [];
  try {
    const parsed = JSON.parse(storage.getItem('browserless_endpoints') || '[]');
    if (Array.isArray(parsed)) {
      legacyKeys = parsed.filter((k): k is string => typeof k === 'string' && !!k.trim());
    }
  } catch {
    legacyKeys = [];
  }

  const migrated = normalizeSettings({
    bangumiToken: legacyToken,
    browserlessKeys: legacyKeys,
    sourcesJson: legacySources || DEFAULT_SOURCE_JSON,
    autoSyncProgress: false,
  });

  writeStoredJson(SETTINGS_STORAGE_KEY, migrated);

  // 清理旧键与旧缓存
  try {
    storage.removeItem('bangumi_token');
    storage.removeItem('source_json');
    storage.removeItem('browserless_endpoints');
    const oldCacheKeys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith('cache_')) oldCacheKeys.push(key);
    }
    oldCacheKeys.forEach((key) => storage.removeItem(key));
  } catch {
    /* ignore */
  }

  return migrated;
}

export function saveSettings(settings: Settings): void {
  writeStoredJson(SETTINGS_STORAGE_KEY, settings);
}
