import { API_BASE_URL } from '@/core/config';

export type BtSourceId = 'mikan' | 'dmhy';
export type BtSourceFilter = 'all' | BtSourceId;

export interface BtSearchItem {
  id: string;
  title: string;
  source: BtSourceId;
  magnet: string;
  torrentUrl?: string;
  pageUrl?: string;
  sizeBytes?: number;
  pubDate?: string;
  description?: string;
}

export interface BtSearchResult {
  keyword: string;
  items: BtSearchItem[];
  errors: string[];
}

export async function searchBt(
  keyword: string,
  source: BtSourceFilter = 'all',
  signal?: AbortSignal,
): Promise<BtSearchResult> {
  const query = new URLSearchParams({ keyword: keyword.trim(), source });
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(`${API_BASE_URL}/bt/search?${query.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const text = await response.text();
    let data: Partial<BtSearchResult> & { error?: string } = {};
    try {
      data = text ? (JSON.parse(text) as typeof data) : {};
    } catch {
      /* ignore */
    }
    if (!response.ok) {
      throw new Error(data.error || `BT 搜索失败（HTTP ${response.status}）`);
    }
    return {
      keyword: data.keyword ?? keyword,
      items: Array.isArray(data.items) ? data.items : [],
      errors: Array.isArray(data.errors) ? data.errors : [],
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
