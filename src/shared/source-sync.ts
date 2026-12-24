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

export interface SyncConflict {
  name: string;
  existing: MediaSource;
  incoming: MediaSource;
}

export interface SyncPartition {
  additions: MediaSource[];
  conflicts: SyncConflict[];
  duplicates: number;
}

/** 把远端片源分为新增与同名冲突（不直接覆盖任何现有配置）。 */
export function partitionIncoming(existing: MediaSource[], incoming: MediaSource[]): SyncPartition {
  const existingByName = new Map(existing.map((s) => [s.arguments.name, s]));
  const additions: MediaSource[] = [];
  const conflicts: SyncConflict[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const source of incoming) {
    const name = source.arguments.name;
    if (seen.has(name)) {
      duplicates++;
      continue;
    }
    seen.add(name);
    const current = existingByName.get(name);
    if (current) {
      conflicts.push({ name, existing: current, incoming: source });
    } else {
      additions.push(source);
    }
  }

  additions.sort((a, b) => (a.arguments.tier ?? 100) - (b.arguments.tier ?? 100));
  conflicts.sort((a, b) => a.name.localeCompare(b.name));
  return { additions, conflicts, duplicates };
}

export type SyncChoice = 'keep' | 'overwrite';

export interface AppliedSync {
  merged: MediaSource[];
  added: number;
  kept: number;
  overwritten: number;
}

/** 按用户对每个同名冲突的选择合并：保留现有或替换为远端。 */
export function applySyncChoices(
  existing: MediaSource[],
  additions: MediaSource[],
  conflicts: SyncConflict[],
  choices: Record<string, SyncChoice>,
): AppliedSync {
  const incomingByName = new Map(conflicts.map((c) => [c.name, c.incoming]));
  let kept = 0;
  let overwritten = 0;

  const merged = existing.map((source) => {
    const incomingSource = incomingByName.get(source.arguments.name);
    if (!incomingSource) return source;
    if (choices[source.arguments.name] === 'overwrite') {
      overwritten++;
      return incomingSource;
    }
    kept++;
    return source;
  });

  const sortedAdditions = [...additions].sort(
    (a, b) => (a.arguments.tier ?? 100) - (b.arguments.tier ?? 100),
  );

  return {
    merged: [...merged, ...sortedAdditions],
    added: sortedAdditions.length,
    kept,
    overwritten,
  };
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
