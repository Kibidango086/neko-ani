import { API_BASE_URL, CACHE_TTL, SOURCE_SEARCH_CONCURRENCY } from '@/core/config';
import { requireBridgeText } from '@/core/bridge';
import { mapLimitSettled, raceAbort } from '@/shared/async';
import { persistentCache } from '@/shared/cache';
import { AppError, createCancelledError, isAbortError, toErrorMessage } from '@/shared/errors';
import {
  buildSearchUrl,
  parseEpisodes,
  parseJsonSearchResults,
  parseSearchResults,
} from '@/shared/source-parser';
import {
  getJsonApiEpisodes,
  resolveJsonApiVideoUrl,
  searchJsonApiSource,
} from './json-api';
import { getKazumiEpisodes, searchKazumiSource } from './kazumi';
import type {
  ExtractVideoRequest,
  ExtractVideoResponse,
  MediaSource,
  VideoEpisode,
  VideoSourceResult,
} from '@/shared/types';

const inflight = new Map<string, Promise<unknown>>();

async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const hit = persistentCache.get<T>(key);
  if (hit !== undefined) return hit;
  if (signal?.aborted) throw createCancelledError();

  let promise = inflight.get(key) as Promise<T> | undefined;
  if (!promise) {
    promise = loader()
      .then((value) => {
        persistentCache.set(key, value, ttlMs);
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, promise);
  }
  return raceAbort(promise, signal);
}

function parseHtmlDocument(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

export async function searchSource(
  source: MediaSource,
  keyword: string,
  signal?: AbortSignal,
): Promise<VideoSourceResult[]> {
  const q = keyword.trim();
  if (!q) return [];
  const { name, searchConfig, tier = 100 } = source.arguments;
  const key = `source-search:v2:${name}:${q}`;

  if (source.factoryId === 'json-api') {
    return cached(key, CACHE_TTL.sourceSearch, () => searchJsonApiSource(source, q, signal), signal);
  }
  if (source.factoryId === 'kazumi') {
    return cached(key, CACHE_TTL.sourceSearch, () => searchKazumiSource(source, q, signal), signal);
  }

  const isJsonPath = (searchConfig.subjectFormatId || 'a') === 'json-path-indexed';

  return cached(
    key,
    CACHE_TTL.sourceSearch,
    async () => {
      const searchUrl = buildSearchUrl(searchConfig, q);
      const headers: Record<string, string> = {};
      if (searchConfig.userAgent?.trim()) headers['User-Agent'] = searchConfig.userAgent.trim();
      if (isJsonPath) headers.Accept = 'application/json, text/plain, */*';
      const { text } = await requireBridgeText(searchUrl, { headers, timeout: 25000 });
      if (isJsonPath) {
        return parseJsonSearchResults(text, searchConfig, name, tier, searchUrl);
      }
      const doc = parseHtmlDocument(text);
      return parseSearchResults(doc, searchConfig, name, tier, searchUrl);
    },
    signal,
  );
}

export interface SourceSearchUpdate {
  sourceName: string;
  sourceTier: number;
  status: 'done' | 'error';
  results: VideoSourceResult[];
  error?: string;
}

export interface SearchSourcesOptions {
  signal?: AbortSignal;
  concurrency?: number;
  onUpdate?: (update: SourceSearchUpdate) => void;
}

export async function searchSources(
  sources: MediaSource[],
  keyword: string,
  options: SearchSourcesOptions = {},
): Promise<VideoSourceResult[]> {
  const { signal, concurrency = SOURCE_SEARCH_CONCURRENCY, onUpdate } = options;
  if (!keyword.trim() || sources.length === 0) return [];

  const settled = await mapLimitSettled(sources, concurrency, async (source) => {
    if (signal?.aborted) throw createCancelledError();
    const { name, tier = 100 } = source.arguments;
    try {
      const results = await searchSource(source, keyword, signal);
      onUpdate?.({ sourceName: name, sourceTier: tier, status: 'done', results });
      return results;
    } catch (error) {
      if (isAbortError(error)) throw error;
      const message = toErrorMessage(error, '搜索失败');
      onUpdate?.({ sourceName: name, sourceTier: tier, status: 'error', results: [], error: message });
      throw error;
    }
  });

  const all: VideoSourceResult[] = [];
  const seen = new Set<string>();
  for (const item of settled) {
    if (!item.ok) continue;
    for (const result of item.value) {
      const dedupeKey = `${result.sourceName}\u0000${result.url}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      all.push(result);
    }
  }
  return all;
}

export async function getEpisodes(
  source: MediaSource,
  detailUrl: string,
  signal?: AbortSignal,
): Promise<VideoEpisode[]> {
  const { name, searchConfig } = source.arguments;
  const key = `source-episodes:v2:${name}:${detailUrl}`;

  if (source.factoryId === 'json-api') {
    return cached(key, CACHE_TTL.sourceEpisodes, () => getJsonApiEpisodes(source, detailUrl, signal), signal);
  }
  if (source.factoryId === 'kazumi') {
    return cached(key, CACHE_TTL.sourceEpisodes, () => getKazumiEpisodes(source, detailUrl, signal), signal);
  }

  return cached(
    key,
    CACHE_TTL.sourceEpisodes,
    async () => {
      const headers: Record<string, string> = {};
      if (searchConfig.userAgent?.trim()) headers['User-Agent'] = searchConfig.userAgent.trim();
      const { text } = await requireBridgeText(detailUrl, { headers, timeout: 25000 });
      const doc = parseHtmlDocument(text);
      return parseEpisodes(doc, searchConfig, detailUrl);
    },
    signal,
  );
}

let keyCursor = 0;

export function pickBrowserlessKey(keys: string[]): string | undefined {
  if (keys.length === 0) return undefined;
  const key = keys[keyCursor % keys.length];
  keyCursor = (keyCursor + 1) % keys.length;
  return key;
}

async function postExtract(
  body: ExtractVideoRequest,
  signal?: AbortSignal,
): Promise<ExtractVideoResponse> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 55000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const response = await fetch(`${API_BASE_URL}/extract-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      /* ignore */
    }
    if (!response.ok) {
      const message =
        (typeof data.error === 'string' && data.error) ||
        (typeof data.message === 'string' && data.message) ||
        `视频解析失败（HTTP ${response.status}）`;
      throw new AppError(
        response.status === 404 ? 'not_found' : 'http',
        message,
        response.status,
      );
    }
    return {
      videoUrl: typeof data.videoUrl === 'string' ? data.videoUrl : null,
      debug: data.debug as ExtractVideoResponse['debug'],
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timedOut) throw new AppError('timeout', '视频解析超时，请重试或更换片源');
    if (error instanceof AppError) throw error;
    throw new AppError('network', '无法连接解析服务，请确认后端已部署');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function extractVideoUrl(
  source: MediaSource,
  episode: VideoEpisode,
  browserlessKeys: string[],
  signal?: AbortSignal,
): Promise<string | null> {
  const episodeUrl = episode.url;

  if (source.factoryId === 'json-api') {
    const key = `video:v2:jsonapi:${episodeUrl}`;
    const hit = persistentCache.get<string>(key);
    if (hit !== undefined) return hit;
    if (signal?.aborted) throw createCancelledError();
    const url = await resolveJsonApiVideoUrl(source, episode, signal);
    if (url) persistentCache.set(key, url, 60_000);
    return url;
  }

  const key = `video:v2:${episodeUrl}`;
  const hit = persistentCache.get<string>(key);
  if (hit !== undefined) return hit;
  if (signal?.aborted) throw createCancelledError();

  const searchConfig = source.arguments.searchConfig;
  const body: ExtractVideoRequest = {
    episodeUrl,
    matchVideo: searchConfig.matchVideo ?? {},
    userAgent: searchConfig.userAgent?.trim() || undefined,
    browserlessKey: pickBrowserlessKey(browserlessKeys),
  };
  const result = await postExtract(body, signal);
  if (result.videoUrl) persistentCache.set(key, result.videoUrl, CACHE_TTL.videoUrl);
  return result.videoUrl;
}

export interface PlaybackHeaders {
  referer?: string;
  userAgent?: string;
  cookie?: string;
  extra?: Record<string, string>;
}

/** 计算播放视频流时需要附带的请求头（来自片源配置）。 */
export function getPlaybackHeaders(source: MediaSource, episodeUrl: string): PlaybackHeaders {
  const cfg = source.arguments.searchConfig;

  if (source.factoryId === 'json-api') {
    const play = cfg.play ?? {};
    const extra: Record<string, string> = {};
    for (const line of (play.videoHeaders ?? '').split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const name = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      if (name) extra[name] = value;
    }
    let referer = play.referer?.trim() || episodeUrl;
    for (const key of Object.keys(extra)) {
      if (key.toLowerCase() === 'referer') {
        referer = extra[key];
        delete extra[key];
      } else if (key.toLowerCase() === 'user-agent') {
        delete extra[key];
      }
    }
    return {
      referer,
      userAgent: cfg.userAgent?.trim() || undefined,
      extra,
    };
  }

  const mv = cfg.matchVideo ?? {};
  return {
    referer: mv.addHeadersToVideo?.referer?.trim() || episodeUrl,
    userAgent: cfg.userAgent?.trim() || mv.addHeadersToVideo?.userAgent?.trim() || undefined,
    cookie: mv.cookies?.trim() || undefined,
  };
}

export function clearSourceCaches(): void {
  persistentCache.deletePrefix('source-search:');
  persistentCache.deletePrefix('source-episodes:');
  persistentCache.deletePrefix('video:');
  inflight.clear();
}
