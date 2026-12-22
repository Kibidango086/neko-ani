import { requireBridgeRequest, responseToText } from '@/core/bridge';
import { AppError, createCancelledError, isAbortError } from '@/shared/errors';
import { evaluateJsonPath, selectFirstString } from '@/shared/jsonpath';
import { compileRegex } from '@/shared/regex';
import { getSearchConfigFlags, getSearchKeyword } from '@/shared/source-parser';
import {
  extractTemplateVariables,
  isAbsoluteHttpUrl,
  parseHeaderLines,
  resolveAgainstBase,
  substituteTemplate,
} from '@/shared/template';
import type {
  JsonApiRequestConfig,
  MediaSource,
  SearchConfig,
  VideoEpisode,
  VideoSourceResult,
} from '@/shared/types';

const MAX_SEARCH_RESULTS = 12;
const DEFAULT_SORT_PATTERN = String.raw`第\s*(?<ep>.+)\s*[话集]`;
const DEFAULT_TYPE_MAPPING = 'main=MainStory\nsp=SP\nova=OVA\noad=OAD\nmovie=MainStory\nex=SP';

interface PreparedRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

function mergeHeaders(
  common: Array<[string, string]>,
  specific: Array<[string, string]>,
  variables: Record<string, string>,
): Record<string, string> {
  const merged = new Map<string, [string, string]>();
  for (const [name, value] of [...common, ...specific]) {
    const rendered = substituteTemplate(value, variables, 'none');
    merged.set(name.toLowerCase(), [name, rendered]);
  }
  const result: Record<string, string> = {};
  for (const [name, value] of merged.values()) result[name] = value;
  return result;
}

function prepareJsonApiRequest(
  config: SearchConfig,
  request: JsonApiRequestConfig,
  variables: Record<string, string>,
): PreparedRequest | null {
  if (!request.url || !request.url.trim()) return null;

  const substitutedUrl = substituteTemplate(request.url.trim(), variables, 'url');
  const baseUrl = config.baseUrl?.trim() || '';
  const url = resolveAgainstBase(substitutedUrl, baseUrl);
  if (!url) return null;

  const method = (request.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
  const headers = mergeHeaders(
    parseHeaderLines(config.headers),
    parseHeaderLines(request.headers),
    variables,
  );

  if (!Object.keys(headers).some((h) => h.toLowerCase() === 'accept')) {
    headers.Accept = 'application/json, text/plain, */*';
  }
  if (config.userAgent?.trim() && !Object.keys(headers).some((h) => h.toLowerCase() === 'user-agent')) {
    headers['User-Agent'] = config.userAgent.trim();
  }

  let body: string | undefined;
  if (method === 'POST' && request.body && request.body.trim()) {
    body = substituteTemplate(request.body, variables, 'json');
    try {
      JSON.parse(body);
    } catch {
      throw new AppError('validation', 'json-api 请求体模板代入后不是合法 JSON');
    }
    if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/json';
    }
  }

  return { url, method, headers, body };
}

async function executeJsonApiRequest(
  config: SearchConfig,
  request: JsonApiRequestConfig,
  variables: Record<string, string>,
  signal?: AbortSignal,
): Promise<unknown | null> {
  if (signal?.aborted) throw createCancelledError();
  const prepared = prepareJsonApiRequest(config, request, variables);
  if (!prepared) return null;

  try {
    const response = await requireBridgeRequest(prepared.url, {
      method: prepared.method,
      headers: prepared.headers,
      body: prepared.body,
      responseType: 'text',
      timeout: 25_000,
    });
    if (response.status === 404) return null;
    const text = responseToText(response).trim();
    if (!text) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (error instanceof AppError && error.status === 404) return null;
    throw error;
  }
}

function guessLastSegment(url: string): string {
  try {
    const pathname = new URL(url).pathname.replace(/\/+$/, '');
    const segment = pathname.split('/').filter(Boolean).pop();
    return segment ? decodeURIComponent(segment) : '';
  } catch {
    return '';
  }
}

function subjectIdFromUrl(config: SearchConfig, detailUrl: string): string | null {
  const template = config.search?.subjectUrlTemplate;
  if (template) {
    const extracted = extractTemplateVariables(template, detailUrl);
    if (extracted?.id) return extracted.id;
  }
  const guess = guessLastSegment(detailUrl);
  return guess || null;
}

export async function searchJsonApiSource(
  source: MediaSource,
  keyword: string,
  signal?: AbortSignal,
): Promise<VideoSourceResult[]> {
  const config = source.arguments.searchConfig;
  const stage = config.search;
  if (!stage?.request?.url) return [];

  const flags = getSearchConfigFlags(config);
  const searchKeyword = getSearchKeyword(keyword, flags) || keyword.trim();
  const variables = {
    keyword: searchKeyword,
    page: '1',
    pageSize: String(stage.pageSize ?? 20),
  };

  const json = await executeJsonApiRequest(config, stage.request, variables, signal);
  if (json === null) return [];

  const items = evaluateJsonPath(json, stage.selectItems?.trim() || '$[*]');
  const results: VideoSourceResult[] = [];
  const seen = new Set<string>();
  const baseUrl = config.baseUrl?.trim() || '';

  for (const item of items) {
    const id = selectFirstString(item, stage.selectId?.trim() || '$.id');
    const name = selectFirstString(item, stage.selectName?.trim() || '$.title');
    if (!id || !name) continue;

    const rawUrl = substituteTemplate(
      stage.subjectUrlTemplate?.trim() || '{id}',
      { id },
      'none',
    );
    const url = resolveAgainstBase(rawUrl, baseUrl) ?? (isAbsoluteHttpUrl(rawUrl) ? rawUrl : null);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    results.push({
      sourceName: source.arguments.name,
      sourceTier: source.arguments.tier ?? 100,
      title: name,
      url,
    });
    if (results.length >= MAX_SEARCH_RESULTS) break;
  }

  return results;
}

function extractSortFromName(name: string, pattern: string | undefined): string {
  const effective = pattern === undefined ? DEFAULT_SORT_PATTERN : pattern;
  if (!effective) return normalizeSortText(name);
  const regex = compileRegex(effective);
  if (!regex) return normalizeSortText(name);
  const match = regex.exec(name);
  if (!match) return normalizeSortText(name);
  const raw = match.groups?.ep ?? match[1] ?? name;
  return normalizeSortText(raw);
}

function normalizeSortText(raw: string): string {
  const trimmed = raw.trim();
  const numeric = trimmed.match(/^0*(\d+(?:\.\d+)?)$/);
  if (numeric) return numeric[1];
  return trimmed;
}

function parseTypeMapping(text: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of (text ?? DEFAULT_TYPE_MAPPING).split(/\r?\n/)) {
    const index = line.indexOf('=');
    if (index <= 0) continue;
    const key = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (key && value) map.set(key, value);
  }
  return map;
}

export async function getJsonApiEpisodes(
  source: MediaSource,
  detailUrl: string,
  signal?: AbortSignal,
): Promise<VideoEpisode[]> {
  const config = source.arguments.searchConfig;
  const stage = config.subject;
  const fields = stage?.episodes;
  if (!stage?.request?.url || !fields) return [];

  const subjectId = subjectIdFromUrl(config, detailUrl);
  if (!subjectId) return [];

  const json = await executeJsonApiRequest(
    config,
    stage.request,
    { id: subjectId, url: detailUrl, name: '' },
    signal,
  );
  if (json === null) return [];

  const groups: Array<{ channel?: string; items: unknown[] }> = [];
  const format = (stage.channelFormatId || 'no-channel').toLowerCase();

  if (format === 'grouped' && stage.channelFormatGrouped) {
    const grouped = stage.channelFormatGrouped;
    const channels = evaluateJsonPath(json, grouped.selectChannels?.trim() || '$[*]');
    for (const channelItem of channels) {
      const channelName =
        selectFirstString(channelItem, grouped.selectChannelName?.trim() || '$.name') ?? undefined;
      const items = evaluateJsonPath(
        channelItem,
        fields.selectEpisodes?.trim() || '$[*]',
      );
      groups.push({ channel: channelName, items });
    }
  } else {
    groups.push({
      items: evaluateJsonPath(json, fields.selectEpisodes?.trim() || '$[*]'),
    });
  }

  const typeMap = parseTypeMapping(fields.typeMapping);
  const baseUrl = config.baseUrl?.trim() || '';
  const episodes: VideoEpisode[] = [];
  const seen = new Set<string>();

  for (const group of groups) {
    for (const item of group.items) {
      const id = selectFirstString(item, fields.selectId?.trim() || '$.id');
      if (!id) continue;
      const name = selectFirstString(item, fields.selectName?.trim() || '$.title') ?? '';

      const rawSort = fields.selectSort
        ? selectFirstString(item, fields.selectSort.trim())
        : null;
      let sort = rawSort ? normalizeSortText(rawSort) : extractSortFromName(name, fields.matchEpisodeSortFromName);

      const typeValue = fields.selectType
        ? selectFirstString(item, fields.selectType.trim())
        : null;
      const mappedType = typeValue ? typeMap.get(typeValue.toLowerCase()) : undefined;
      const isMain =
        !mappedType || mappedType.toLowerCase() === 'mainstory' || mappedType.toLowerCase() === 'main';
      if (!isMain) {
        sort = `${mappedType}${sort}`;
      }

      const rawUrl = substituteTemplate(
        fields.episodeUrlTemplate?.trim() || '{id}',
        { id, subjectId },
        'none',
      );
      const url =
        resolveAgainstBase(rawUrl, baseUrl) ?? (isAbsoluteHttpUrl(rawUrl) ? rawUrl : null);
      if (!url) continue;
      const dedupeKey = `${group.channel ?? ''}\u0000${url}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const titleTemplate = fields.nameTemplate?.trim() || '{sort} {name}';
      let title = substituteTemplate(titleTemplate, { sort, name, id }, 'none').trim();
      if (!title) title = name || id;
      if (!isMain) title = `[${mappedType}] ${title}`;

      const rawVideo = fields.selectVideoUrl
        ? selectFirstString(item, fields.selectVideoUrl.trim())
        : null;
      const videoUrl = rawVideo
        ? resolveAgainstBase(rawVideo, baseUrl) ?? (isAbsoluteHttpUrl(rawVideo) ? rawVideo : undefined)
        : undefined;

      episodes.push({
        title,
        url,
        sort,
        ...(group.channel ? { channel: group.channel } : {}),
        id,
        subjectId,
        ...(videoUrl ? { videoUrl } : {}),
      });
    }
  }

  return episodes;
}

export async function resolveJsonApiVideoUrl(
  source: MediaSource,
  episode: VideoEpisode,
  signal?: AbortSignal,
): Promise<string | null> {
  const config = source.arguments.searchConfig;
  const play = config.play;
  if (!play) return episode.videoUrl ?? null;
  if (!play.request?.url) return episode.videoUrl ?? null;

  const variables: Record<string, string> = {
    id: episode.id ?? '',
    url: episode.url,
    name: episode.title,
    subjectId: episode.subjectId ?? '',
    subjectUrl: '',
    subjectName: '',
    ...(episode.channel ? { channel: episode.channel, channelMatch: episode.channel } : {}),
  };

  const json = await executeJsonApiRequest(config, play.request, variables, signal);
  if (json === null) return episode.videoUrl ?? null;

  const selectVideoUrl = play.selectVideoUrl?.trim() || '$.url';
  const selectCandidates = play.selectCandidates?.trim();
  const baseUrl = config.baseUrl?.trim() || '';

  if (selectCandidates) {
    const candidates = evaluateJsonPath(json, selectCandidates)
      .map((item) => {
        const rawUrl = selectFirstString(item, selectVideoUrl);
        const url = rawUrl
          ? resolveAgainstBase(rawUrl, baseUrl) ?? (isAbsoluteHttpUrl(rawUrl) ? rawUrl : null)
          : null;
        const channel = play.selectCandidateChannel
          ? selectFirstString(item, play.selectCandidateChannel.trim())
          : null;
        return { url, channel };
      })
      .filter((c): c is { url: string; channel: string | null } => !!c.url);

    if (episode.channel && play.selectCandidateChannel) {
      const matched = candidates.find(
        (c) => c.channel?.toLowerCase() === episode.channel?.toLowerCase(),
      );
      if (matched) return matched.url;
      if (play.fallbackToFirstCandidate === false) return null;
    }
    return candidates[0]?.url ?? episode.videoUrl ?? null;
  }

  const raw = selectFirstString(json, selectVideoUrl);
  if (!raw) return episode.videoUrl ?? null;
  return resolveAgainstBase(raw, baseUrl) ?? (isAbsoluteHttpUrl(raw) ? raw : null);
}
