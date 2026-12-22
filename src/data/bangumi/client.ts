import { BANGUMI_BASE_URL } from '@/core/config';
import { getBridge, waitForBridge } from '@/core/bridge';
import { AppError, isAbortError } from '@/shared/errors';
import type {
  BangumiCalendarDay,
  BangumiCollection,
  BangumiEpisode,
  BangumiEpisodeCollection,
  BangumiPaged,
  BangumiSearchResponse,
  BangumiSubject,
  BangumiUser,
  CollectionType,
} from '@/shared/types';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function parseErrorBody(raw: string): string | undefined {
  try {
    const parsed = JSON.parse(raw) as { description?: string; title?: string; message?: string };
    return parsed.description || parsed.title || parsed.message;
  } catch {
    return undefined;
  }
}

function statusToError(status: number, raw: string): AppError {
  const detail = parseErrorBody(raw);
  if (status === 401) {
    return new AppError('auth', 'Bangumi Token 无效或已过期，请在设置中更新', status);
  }
  if (status === 404) {
    return new AppError('not_found', detail || '未找到对应内容', status);
  }
  return new AppError('http', detail || `Bangumi API 请求失败（HTTP ${status}）`, status);
}

async function directRequest<T>(url: string, options: RequestOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const controller = new AbortController();
  let timedOut = false;
  const timeout = options.timeoutMs ?? 15000;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
      credentials: 'omit',
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => '');
      throw statusToError(response.status, raw);
    }
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (timedOut) throw new AppError('timeout', 'Bangumi 请求超时');
    if (error instanceof AppError) throw error;
    throw new AppError('network', '无法连接 Bangumi API，请检查网络');
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function bridgeRequest<T>(url: string, options: RequestOptions): Promise<T> {
  const bridge = getBridge() ?? (await waitForBridge(1000));
  if (!bridge) throw new AppError('network', '无法连接 Bangumi API');

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const response = await bridge.fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    responseType: 'text',
    timeout: options.timeoutMs ?? 15000,
  });
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (response.status === 204) return undefined as T;
  const text = typeof response.data === 'string' ? response.data : new TextDecoder().decode(response.data);
  if (response.status >= 400) throw statusToError(response.status, text);
  try {
    return (text ? JSON.parse(text) : undefined) as T;
  } catch {
    throw new AppError('network', 'Bangumi API 返回了无效数据');
  }
}

/** 优先直连（Bangumi API 支持 CORS），失败时回退到油猴 bridge。 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = `${BANGUMI_BASE_URL}${path}`;
  try {
    return await directRequest<T>(url, options);
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (error instanceof AppError && error.code !== 'network' && error.code !== 'timeout') {
      throw error;
    }
    try {
      return await bridgeRequest<T>(url, options);
    } catch (bridgeError) {
      if (bridgeError instanceof AppError) throw bridgeError;
      throw error;
    }
  }
}

export interface SearchSubjectsOptions {
  limit?: number;
  offset?: number;
  sort?: 'match' | 'heat' | 'rank' | 'score';
  signal?: AbortSignal;
}

export function searchSubjects(
  keyword: string,
  options: SearchSubjectsOptions = {},
): Promise<BangumiSearchResponse> {
  const { limit = 20, offset = 0, sort = 'match', signal } = options;
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  return request<BangumiSearchResponse>(`/v0/search/subjects?${query.toString()}`, {
    method: 'POST',
    body: { keyword, sort, filter: { type: [2] } },
    signal,
  }).then((data) => ({
    data: Array.isArray(data?.data) ? data.data : [],
    total: typeof data?.total === 'number' ? data.total : 0,
    limit,
    offset,
  }));
}

export function getSubject(id: number, signal?: AbortSignal): Promise<BangumiSubject> {
  return request<BangumiSubject>(`/v0/subjects/${id}`, { signal });
}

export function getCalendar(signal?: AbortSignal): Promise<BangumiCalendarDay[]> {
  return request<BangumiCalendarDay[]>('/calendar', { signal }).then((data) =>
    Array.isArray(data) ? data : [],
  );
}

/** 获取当前用户对某条目的章节收藏（含章节 id 与观看状态），用于更新进度。 */
export async function getUserSubjectEpisodes(
  token: string,
  subjectId: number,
  signal?: AbortSignal,
): Promise<BangumiEpisode[]> {
  const limit = 1000;
  const episodes: BangumiEpisode[] = [];
  for (let page = 0; page < 3; page++) {
    const offset = page * limit;
    const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    const res = await request<BangumiPaged<BangumiEpisodeCollection>>(
      `/v0/users/-/collections/${subjectId}/episodes?${query.toString()}`,
      { token, signal },
    );
    const data = Array.isArray(res?.data) ? res.data : [];
    for (const item of data) {
      if (item?.episode && item.episode.type === 0) episodes.push(item.episode);
    }
    if (data.length < limit || (typeof res.total === 'number' && offset + data.length >= res.total)) {
      break;
    }
  }
  return episodes.sort((a, b) => a.sort - b.sort);
}

export function getMe(token: string, signal?: AbortSignal): Promise<BangumiUser> {
  return request<BangumiUser>('/v0/me', { token, signal });
}

export interface CollectionsOptions {
  subjectType?: number;
  type?: CollectionType;
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}

export function getUserCollections(
  token: string,
  username: string,
  options: CollectionsOptions = {},
): Promise<BangumiPaged<BangumiCollection>> {
  const { subjectType = 2, type, limit = 24, offset = 0, signal } = options;
  const query = new URLSearchParams({
    subject_type: String(subjectType),
    limit: String(limit),
    offset: String(offset),
  });
  if (type) query.set('type', String(type));
  return request<BangumiPaged<BangumiCollection>>(
    `/v0/users/${encodeURIComponent(username)}/collections?${query.toString()}`,
    { token, signal },
  ).then((res) => ({
    data: Array.isArray(res?.data) ? res.data : [],
    total: typeof res?.total === 'number' ? res.total : 0,
    limit,
    offset,
  }));
}

/** 获取单个条目收藏；未收藏时返回 null。 */
export async function getUserCollection(
  token: string,
  username: string,
  subjectId: number,
  signal?: AbortSignal,
): Promise<BangumiCollection | null> {
  try {
    return await request<BangumiCollection>(
      `/v0/users/${encodeURIComponent(username)}/collections/${subjectId}`,
      { token, signal },
    );
  } catch (error) {
    if (error instanceof AppError && error.code === 'not_found') return null;
    throw error;
  }
}

export interface CollectionModifyPayload {
  type?: CollectionType;
  rate?: number;
  comment?: string;
  private?: boolean;
  tags?: string[];
}

export function upsertCollection(
  token: string,
  subjectId: number,
  payload: CollectionModifyPayload,
  signal?: AbortSignal,
): Promise<void> {
  return request<void>(`/v0/users/-/collections/${subjectId}`, {
    method: 'POST',
    token,
    body: payload,
    signal,
  });
}

/** 批量更新章节收藏状态（0 未收藏 / 1 想看 / 2 看过 / 3 抛弃）。 */
export function patchEpisodeCollection(
  token: string,
  subjectId: number,
  episodeIds: number[],
  type: 0 | 1 | 2 | 3,
  signal?: AbortSignal,
): Promise<void> {
  return request<void>(`/v0/users/-/collections/${subjectId}/episodes`, {
    method: 'PATCH',
    token,
    body: { episode_id: episodeIds, type },
    signal,
  });
}
