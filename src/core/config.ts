export const BANGUMI_BASE_URL = 'https://api.bgm.tv';

export const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';

export const STORAGE_PREFIX = 'neko-ani:v1:';
export const SETTINGS_STORAGE_KEY = 'settings';

export const SOURCE_SEARCH_CONCURRENCY = 4;

/** 各类缓存 TTL（毫秒） */
export const CACHE_TTL = {
  subject: 12 * 60 * 60 * 1000,
  episodes: 6 * 60 * 60 * 1000,
  calendar: 60 * 60 * 1000,
  search: 30 * 60 * 1000,
  sourceSearch: 30 * 60 * 1000,
  sourceEpisodes: 2 * 60 * 60 * 1000,
  videoUrl: 5 * 60 * 1000,
  me: 10 * 60 * 1000,
  collection: 60 * 1000,
} as const;

export const DEFAULT_SOURCE_JSON = JSON.stringify(
  { exportedMediaSourceDataList: { mediaSources: [] } },
  null,
  2,
);
