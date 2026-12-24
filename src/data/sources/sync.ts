import { API_BASE_URL } from '@/core/config';
import { toErrorMessage } from '@/shared/errors';
import {
  ANIMEKO_SYNC_URL,
  KAZUMI_INDEX_URL,
  KAZUMI_RULE_BASE_URL,
  convertKazumiRule,
  mergeSources,
} from '@/shared/source-sync.js';
import type { MediaSource } from '@/shared/types';

export { ANIMEKO_SYNC_URL, KAZUMI_INDEX_URL, KAZUMI_RULE_BASE_URL, convertKazumiRule, mergeSources };

export interface SyncResult {
  merged: MediaSource[];
  added: MediaSource[];
  kept: number;
  animekoCount: number;
  kazumiCount: number;
  kazumiSkipped: number;
  errors: string[];
  warnings: string[];
}

interface SyncApiResponse {
  animeko?: {
    sources?: MediaSource[];
    errors?: string[];
    warnings?: string[];
  };
  kazumi?: {
    sources?: MediaSource[];
    skipped?: number;
    errors?: string[];
  };
  error?: string;
}

export async function syncAllSources(
  existing: MediaSource[],
  options: { animekoUrl?: string } = {},
): Promise<SyncResult> {
  const query = new URLSearchParams();
  if (options.animekoUrl?.trim()) query.set('animekoUrl', options.animekoUrl.trim());
  const url = `${API_BASE_URL}/sources/sync${query.toString() ? `?${query.toString()}` : ''}`;

  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch (error) {
    throw new Error(`无法连接同步服务：${toErrorMessage(error, '网络错误')}`);
  }
  const text = await response.text();
  let data: SyncApiResponse = {};
  try {
    data = text ? (JSON.parse(text) as SyncApiResponse) : {};
  } catch {
    /* ignore */
  }
  if (!response.ok) {
    throw new Error(data.error || `同步失败（HTTP ${response.status}）`);
  }

  const animekoSources = Array.isArray(data.animeko?.sources) ? data.animeko.sources : [];
  const kazumiSources = Array.isArray(data.kazumi?.sources) ? data.kazumi.sources : [];
  const errors = [
    ...(Array.isArray(data.animeko?.errors) ? data.animeko.errors : []),
    ...(Array.isArray(data.kazumi?.errors) ? data.kazumi.errors : []),
  ];
  const warnings = Array.isArray(data.animeko?.warnings) ? data.animeko.warnings : [];

  const merge = mergeSources(existing, [...animekoSources, ...kazumiSources]);

  return {
    merged: merge.merged,
    added: merge.added,
    kept: merge.kept,
    animekoCount: animekoSources.length,
    kazumiCount: kazumiSources.length,
    kazumiSkipped: typeof data.kazumi?.skipped === 'number' ? data.kazumi.skipped : 0,
    errors,
    warnings,
  };
}
