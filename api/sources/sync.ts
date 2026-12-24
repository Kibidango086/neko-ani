import { AppError } from '../../src/shared/errors.js';
import { mapLimitSettled } from '../../src/shared/async.js';
import { isSafeHttpUrl } from '../../src/shared/video.js';
import {
  ANIMEKO_SYNC_URL,
  KAZUMI_INDEX_URL,
  KAZUMI_RULE_BASE_URL,
  convertKazumiRule,
  parseAnimekoSubscription,
} from '../../src/shared/source-sync.js';
import type { KazumiRule, MediaSource } from '../../src/shared/types.js';
import {
  applyCors,
  handlePreflight,
  rateLimit,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

async function fetchJson(url: string, timeoutMs = 20_000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let currentUrl = url;
    for (let hop = 0; hop < 3; hop++) {
      const response = await fetch(currentUrl, {
        headers: { 'User-Agent': UA, Accept: 'application/json, text/plain, */*' },
        signal: controller.signal,
        redirect: 'manual',
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) throw new Error('重定向缺少 Location');
        const nextUrl = new URL(location, currentUrl).href;
        if (!isSafeHttpUrl(nextUrl)) throw new Error('重定向目标不是公网地址');
        currentUrl = nextUrl;
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (!text.trim()) throw new Error('响应为空');
      return JSON.parse(text) as unknown;
    }
    throw new Error('重定向次数过多');
  } finally {
    clearTimeout(timer);
  }
}

interface KazumiIndexItem {
  name: string;
  version?: string;
}

async function fetchKazumi() {
  const index = await fetchJson(KAZUMI_INDEX_URL);
  if (!Array.isArray(index)) throw new Error('Kazumi 规则索引格式无效');
  const items = index.filter(
    (item): item is KazumiIndexItem =>
      !!item && typeof item === 'object' && typeof (item as KazumiIndexItem).name === 'string',
  );

  let skipped = 0;
  const errors: string[] = [];
  const settled = await mapLimitSettled(items, 6, async (item) => {
    try {
      const rule = (await fetchJson(
        `${KAZUMI_RULE_BASE_URL}${encodeURIComponent(item.name)}.json`,
      )) as KazumiRule;
      const mode = String(rule.searchMode || 'xpath');
      const chapterMode = String(rule.chapterMode || mode);
      if (mode === 'api' || chapterMode === 'api' || rule.usePost) {
        skipped++;
        return null;
      }
      return convertKazumiRule(rule);
    } catch (error) {
      errors.push(`${item.name}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  });

  const sources: MediaSource[] = [];
  for (const result of settled) {
    if (result.ok && result.value) sources.push(result.value);
  }
  return { sources, skipped, errors };
}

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

  const limit = rateLimit(req, { bucket: 'sources-sync', limit: 10, windowMs: 60_000 });
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    sendJson(res, 429, { error: '请求过于频繁，请稍后再试' });
    return;
  }

  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const customUrl = (url.searchParams.get('animekoUrl') ?? '').trim();
    const animekoUrl = customUrl || ANIMEKO_SYNC_URL;
    if (customUrl && !isSafeHttpUrl(customUrl)) {
      throw new AppError('validation', 'Animeko 订阅地址必须是公网 http(s) 地址');
    }

    const [animekoResult, kazumiResult] = await Promise.allSettled([
      fetchJson(animekoUrl).then((json) => parseAnimekoSubscription(json)),
      fetchKazumi(),
    ]);

    const animeko =
      animekoResult.status === 'fulfilled'
        ? animekoResult.value
        : {
            sources: [] as MediaSource[],
            errors: [
              `Animeko 订阅：${animekoResult.reason instanceof Error ? animekoResult.reason.message : String(animekoResult.reason)}`,
            ],
            warnings: [] as string[],
          };

    const kazumi =
      kazumiResult.status === 'fulfilled'
        ? kazumiResult.value
        : {
            sources: [] as MediaSource[],
            skipped: 0,
            errors: [
              `Kazumi 规则：${kazumiResult.reason instanceof Error ? kazumiResult.reason.message : String(kazumiResult.reason)}`,
            ],
          };

    sendJson(res, 200, { animeko, kazumi });
  } catch (error) {
    if (error instanceof AppError) {
      sendJson(res, 400, { error: error.message });
      return;
    }
    console.error('[sources/sync]', error instanceof Error ? error.message : error);
    sendJson(res, 500, { error: '片源同步服务暂时不可用' });
  }
}
