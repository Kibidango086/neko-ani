import { requireBridgeText } from '@/core/bridge';
import type { KazumiRule, MediaSource, VideoEpisode, VideoSourceResult } from '@/shared/types';
import { getSearchKeyword, parseEpisodeSort } from '@/shared/source-parser';
import { evaluateXPath, nodeHref, nodeText, relativeXPath } from '@/shared/xpath';

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

function getRule(source: MediaSource): KazumiRule | null {
  const rule = source.arguments.searchConfig.kazumi;
  return rule && rule.searchURL && rule.searchList ? rule : null;
}

function buildHeaders(rule: KazumiRule, detailUrl?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': rule.userAgent?.trim() || DEFAULT_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };
  const referer = rule.referer?.trim() || rule.baseURL?.trim();
  if (referer) headers.Referer = referer;
  else if (detailUrl) headers.Referer = new URL(detailUrl).origin + '/';
  return headers;
}

function resolveUrl(href: string, base: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function parseDocument(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function pickHref(item: Element, expression: string | undefined, doc: Document): string {
  const expr = (expression || '').trim();
  if (!expr || expr === '.') return nodeHref(item);
  const nodes = evaluateXPath(doc, relativeXPath(expr), item);
  for (const node of nodes) {
    const href = nodeHref(node);
    if (href) return href;
  }
  return nodeHref(item);
}

function pickName(item: Element, expression: string | undefined, doc: Document): string {
  const expr = (expression || '').trim();
  if (!expr || expr === '.') return nodeText(item);
  const nodes = evaluateXPath(doc, relativeXPath(expr), item);
  for (const node of nodes) {
    const text = nodeText(node);
    if (text) return text;
  }
  return '';
}

export async function searchKazumiSource(
  source: MediaSource,
  keyword: string,
  signal?: AbortSignal,
): Promise<VideoSourceResult[]> {
  const rule = getRule(source);
  if (!rule?.searchURL || !rule.searchList) return [];

  const keywordValue =
    getSearchKeyword(keyword, { useOnlyFirstWord: false, removeSpecial: true }) || keyword.trim();
  const searchUrl = rule.searchURL.replace(/@keyword/g, encodeURIComponent(keywordValue));
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const { text } = await requireBridgeText(searchUrl, {
    headers: buildHeaders(rule),
    timeout: 25_000,
  });
  const doc = parseDocument(text);
  const base = rule.baseURL?.trim() || new URL(searchUrl).origin + '/';
  const items = evaluateXPath(doc, rule.searchList.trim());
  const results: VideoSourceResult[] = [];
  const seen = new Set<string>();
  const tier = source.arguments.tier ?? 100;

  for (const node of items) {
    if (!(node instanceof Element)) continue;
    const href = pickHref(node, rule.searchResult, doc);
    const url = resolveUrl(href, base);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = pickName(node, rule.searchName, doc) || nodeText(node) || url;
    results.push({
      sourceName: source.arguments.name,
      sourceTier: tier,
      title,
      url,
    });
    if (results.length >= 12) break;
  }

  return results;
}

export async function getKazumiEpisodes(
  source: MediaSource,
  detailUrl: string,
  signal?: AbortSignal,
): Promise<VideoEpisode[]> {
  const rule = getRule(source);
  if (!rule) return [];
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const { text } = await requireBridgeText(detailUrl, {
    headers: buildHeaders(rule, detailUrl),
    timeout: 25_000,
  });
  const doc = parseDocument(text);

  const roadNodes = rule.chapterRoads
    ? evaluateXPath(doc, rule.chapterRoads.trim())
    : [];
  const roads: Array<{ node: Element; channel?: string }> =
    roadNodes.length > 0
      ? roadNodes
          .filter((n): n is Element => n instanceof Element)
          .map((node, index) => ({
            node,
            channel: roadNodes.length > 1 ? `线路 ${index + 1}` : undefined,
          }))
      : doc.documentElement
        ? [{ node: doc.documentElement, channel: undefined }]
        : [];

  const episodes: VideoEpisode[] = [];
  const seen = new Set<string>();

  for (const road of roads) {
    const resultExpr = (rule.chapterResult || '//a').trim();
    const nodes = evaluateXPath(doc, relativeXPath(resultExpr), road.node);
    let index = 0;
    for (const node of nodes) {
      const href = nodeHref(node);
      const url = resolveUrl(href, detailUrl);
      if (!url) continue;
      const key = `${road.channel ?? ''}\u0000${url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const title = nodeText(node) || `第 ${index + 1} 集`;
      const sort = parseEpisodeSort(title, undefined, index);
      episodes.push({
        title,
        url,
        sort,
        ...(road.channel ? { channel: road.channel } : {}),
      });
      index++;
    }
  }

  return episodes;
}
