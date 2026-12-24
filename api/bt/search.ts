import { AppError } from '../../src/shared/errors.js';
import { filterItemsByEpisode, searchBtFeeds, type BtSourceId } from '../_lib/bt.js';
import {
  applyCors,
  handlePreflight,
  rateLimit,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';

const SOURCES: BtSourceId[] = ['mikan', 'dmhy'];

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const corsAllowed = applyCors(req, res);
  if (handlePreflight(req, res, corsAllowed)) return;
  if (!corsAllowed) {
    sendJson(res, 403, { error: 'Origin not allowed' });
    return;
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const limit = rateLimit(req, { bucket: 'bt-search', limit: 30, windowMs: 60_000 });
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    sendJson(res, 429, { error: '请求过于频繁，请稍后再试' });
    return;
  }

  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const keyword = (url.searchParams.get('keyword') ?? '').trim();
    if (!keyword) throw new AppError('validation', '缺少 keyword');
    if (keyword.length > 100) throw new AppError('validation', '关键词过长');

    const sourceParam = url.searchParams.get('source') ?? 'all';
    const sources =
      sourceParam === 'all'
        ? SOURCES
        : SOURCES.filter((source) => source === sourceParam);
    if (sources.length === 0) throw new AppError('validation', 'source 仅支持 mikan / dmhy / all');

    const episodeParam = (url.searchParams.get('episode') ?? '').trim();
    let episode: number | undefined;
    if (episodeParam) {
      const parsed = Number(episodeParam);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 9999) {
        throw new AppError('validation', 'episode 必须是 1-9999 的整数');
      }
      episode = parsed;
    }

    const result = await searchBtFeeds(keyword, sources);
    let items = result.items;
    let episodeMatched: boolean | undefined;
    if (episode != null) {
      const filtered = filterItemsByEpisode(items, episode);
      items = filtered.items;
      episodeMatched = filtered.matched;
    }
    sendJson(res, 200, {
      keyword,
      episode: episode ?? null,
      episodeMatched: episodeMatched ?? null,
      items,
      errors: result.errors,
    });
  } catch (error) {
    if (error instanceof AppError) {
      sendJson(res, 400, { error: error.message });
      return;
    }
    console.error('[bt/search]', error instanceof Error ? error.message : error);
    sendJson(res, 500, { error: 'BT 搜索服务暂时不可用' });
  }
}
