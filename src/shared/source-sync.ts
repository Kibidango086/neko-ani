import { parseSourceSubscription } from './source-schema.js';
import type { KazumiRule, MediaSource } from './types.js';

export const ANIMEKO_SYNC_URL = 'https://sub.creamycake.org/v1/css1.json';
export const KAZUMI_INDEX_URL =
  'https://raw.githubusercontent.com/Predidit/KazumiRules/main/index.json';
export const KAZUMI_RULE_BASE_URL =
  'https://raw.githubusercontent.com/Predidit/KazumiRules/main/';

export interface MergeResult {
  merged: MediaSource[];
  added: MediaSource[];
  kept: number;
}

/** 并入现有配置：同名（arguments.name）保留现有，不覆盖。 */
export function mergeSources(existing: MediaSource[], incoming: MediaSource[]): MergeResult {
  const existingNames = new Set(existing.map((s) => s.arguments.name));
  const addedNames = new Set<string>();
  const added: MediaSource[] = [];
  let kept = 0;

  for (const source of incoming) {
    const name = source.arguments.name;
    if (existingNames.has(name)) {
      kept++;
      continue;
    }
    if (addedNames.has(name)) continue;
    addedNames.add(name);
    added.push(source);
  }

  added.sort((a, b) => (a.arguments.tier ?? 100) - (b.arguments.tier ?? 100));
  return { merged: [...existing, ...added], added, kept };
}

export function convertKazumiRule(rule: KazumiRule): MediaSource | null {
  const name = rule.name?.trim();
  if (!name) return null;
  const required = [
    'searchURL',
    'searchList',
    'searchName',
    'searchResult',
    'chapterRoads',
    'chapterResult',
  ];
  if (required.some((field) => !String(rule[field] ?? '').trim())) return null;

  return {
    id: `kazumi-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    factoryId: 'kazumi',
    version: 1,
    tags: ['kazumi'],
    arguments: {
      name,
      description: `Kazumi 规则${rule.version ? ` v${rule.version}` : ''}`,
      tier: 60,
      searchConfig: {
        searchUrl: rule.searchURL as string,
        rawBaseUrl: rule.baseURL,
        kazumi: rule,
        matchVideo: {
          enableNestedUrl: true,
          matchNestedUrl: '^.+(m3u8|mp4|vip|xigua\\.php).+\\?',
          matchVideoUrl:
            '(?<v>https?://[^\\s"\'<>]+?\\.(?:m3u8|mp4|flv|mkv)(?:\\?[^\\s"\'<>]*)?)',
          addHeadersToVideo: { referer: rule.referer?.trim() || rule.baseURL?.trim() || '' },
        },
      },
    },
  };
}

export function parseAnimekoSubscription(raw: unknown): {
  sources: MediaSource[];
  errors: string[];
  warnings: string[];
} {
  return parseSourceSubscription(JSON.stringify(raw));
}
