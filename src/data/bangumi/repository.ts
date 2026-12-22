import { CACHE_TTL } from '@/core/config';
import { memoryCache, persistentCache, type TTLCache } from '@/shared/cache';
import { createCancelledError } from '@/shared/errors';
import { raceAbort } from '@/shared/async';
import type {
  BangumiCalendarDay,
  BangumiCollection,
  BangumiEpisode,
  BangumiPaged,
  BangumiSearchResponse,
  BangumiSubject,
  BangumiUser,
  CollectionType,
} from '@/shared/types';
import * as api from './client';

const inflight = new Map<string, Promise<unknown>>();

async function loadCached<T>(
  cache: TTLCache,
  cacheTag: 'p' | 'm',
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) return hit;
  if (signal?.aborted) throw createCancelledError();

  const inflightKey = `${cacheTag}:${key}`;
  let promise = inflight.get(inflightKey) as Promise<T> | undefined;
  if (!promise) {
    promise = loader()
      .then((value) => {
        cache.set(key, value, ttlMs);
        return value;
      })
      .finally(() => {
        inflight.delete(inflightKey);
      });
    inflight.set(inflightKey, promise);
  }
  return raceAbort(promise, signal);
}

export interface SearchOptions {
  limit?: number;
  offset?: number;
  sort?: 'match' | 'heat' | 'rank' | 'score';
  signal?: AbortSignal;
}

export function searchSubjects(
  keyword: string,
  options: SearchOptions = {},
): Promise<BangumiSearchResponse> {
  const q = keyword.trim();
  const { limit = 20, offset = 0, sort = 'match', signal } = options;
  if (!q) return Promise.resolve({ data: [], total: 0, limit, offset });

  const key = `search:${encodeURIComponent(q)}:${limit}:${offset}:${sort}`;
  return loadCached(
    persistentCache,
    'p',
    key,
    CACHE_TTL.search,
    () => api.searchSubjects(q, { limit, offset, sort }),
    signal,
  );
}

export function getSubject(id: number, signal?: AbortSignal): Promise<BangumiSubject> {
  return loadCached(
    persistentCache,
    'p',
    `subject:${id}`,
    CACHE_TTL.subject,
    () => api.getSubject(id),
    signal,
  );
}

export function getCalendar(signal?: AbortSignal): Promise<BangumiCalendarDay[]> {
  return loadCached(
    persistentCache,
    'p',
    'calendar',
    CACHE_TTL.calendar,
    () => api.getCalendar(),
    signal,
  );
}

export function getMe(token: string, signal?: AbortSignal): Promise<BangumiUser> {
  if (!token) return Promise.reject(new Error('缺少 Bangumi Token'));
  return loadCached(
    memoryCache,
    'm',
    `me:${token}`,
    CACHE_TTL.me,
    () => api.getMe(token),
    signal,
  );
}

export function getUserCollection(
  token: string,
  username: string,
  subjectId: number,
  signal?: AbortSignal,
): Promise<BangumiCollection | null> {
  return loadCached(
    memoryCache,
    'm',
    `collection:${username}:${subjectId}`,
    CACHE_TTL.collection,
    () => api.getUserCollection(token, username, subjectId),
    signal,
  );
}

export interface CollectionsQuery {
  type?: CollectionType;
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}

export function getUserCollections(
  token: string,
  username: string,
  options: CollectionsQuery = {},
): Promise<BangumiPaged<BangumiCollection>> {
  const { type, limit = 24, offset = 0, signal } = options;
  const key = `collections:${username}:${type ?? 'all'}:${limit}:${offset}`;
  return loadCached(
    memoryCache,
    'm',
    key,
    CACHE_TTL.collection,
    () => api.getUserCollections(token, username, { type, limit, offset }),
    signal,
  );
}

export function getUserSubjectEpisodes(
  token: string,
  subjectId: number,
  signal?: AbortSignal,
): Promise<BangumiEpisode[]> {
  return loadCached(
    memoryCache,
    'm',
    `subject-episodes:${subjectId}`,
    CACHE_TTL.episodes,
    () => api.getUserSubjectEpisodes(token, subjectId),
    signal,
  );
}

function invalidateCollection(username: string, subjectId: number): void {
  memoryCache.delete(`collection:${username}:${subjectId}`);
  memoryCache.delete(`subject-episodes:${subjectId}`);
  memoryCache.deletePrefix(`collections:${username}:`);
}

export async function updateCollectionType(
  token: string,
  username: string,
  subjectId: number,
  type: CollectionType,
): Promise<void> {
  await api.upsertCollection(token, subjectId, { type });
  invalidateCollection(username, subjectId);
}

/**
 * 根据目标进度，仅更新发生变化的章节，避免全量请求。
 */
export async function setEpisodeProgress(
  token: string,
  username: string,
  subjectId: number,
  episodes: BangumiEpisode[],
  currentProgress: number,
  targetProgress: number,
): Promise<void> {
  const max = episodes.length;
  const from = Math.max(0, Math.min(currentProgress, max));
  const to = Math.max(0, Math.min(targetProgress, max));
  if (from === to) return;

  if (to > from) {
    const ids = episodes.slice(from, to).map((ep) => ep.id);
    if (ids.length > 0) await api.patchEpisodeCollection(token, subjectId, ids, 2);
  } else {
    const ids = episodes.slice(to, from).map((ep) => ep.id);
    if (ids.length > 0) await api.patchEpisodeCollection(token, subjectId, ids, 0);
  }
  invalidateCollection(username, subjectId);
}

export function clearRepositoryCaches(): void {
  persistentCache.clear();
  memoryCache.clear();
  inflight.clear();
}
