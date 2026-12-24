import type { SearchConfig, VideoEpisode, VideoSourceResult } from './types.js';
import { selectStringList } from './jsonpath.js';
import { compileRegex, findNamedGroupOrText } from './regex.js';

const MAX_SEARCH_RESULTS = 12;
const DEFAULT_EPISODE_SORT_PATTERN = String.raw`第\s*(?<ep>.+)\s*[话集]`;
const SEGMENT_BOUNDARY = '\uE000';

/* -------------------------------------------------------------------------- */
/* 搜索关键词归一化（移植自 Animeko MediaListFilters / MediaSourceEngineHelpers）  */
/* -------------------------------------------------------------------------- */

const MARKER_WORDS = [
  '剧场总集篇',
  '新剧场版',
  '剧场版',
  '总集篇',
  '大电影',
  '电影版',
  '电影',
  'OVA',
  'OAD',
];

const SPECIAL_CHARS = new Set(
  Array.from(
    '。、，·・[]～“”~—-!@#$%^&*()_+{}|\\;\':",.<>/?【】：「」！？（）《》〈〉『』〜‧•･',
  ),
);
const BRACKET_CHARS = new Set(Array.from('[]【】「」『』《》〈〉()（）{}<>“”'));
const SUFFIX_WORD_RE =
  /^(\d+(st|nd|rd|th)?|I{2,3}|IV|VI{0,3}|IX|S\d+|season\d*|part\d*|vol|volume|movie|animation|第.{1,3}[季期部章]分?)$/i;

function isAsciiLetter(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z]/.test(ch);
}

function isMarkerAt(text: string, index: number, marker: string): boolean {
  const next = text[index + marker.length];
  if (marker === '电影') return !next || !/\p{L}/u.test(next);
  if (marker === 'OVA' || marker === 'OAD') {
    return !isAsciiLetter(text[index - 1]) && !isAsciiLetter(next);
  }
  return true;
}

function replaceMarkers(text: string): string {
  if (!MARKER_WORDS.some((m) => text.includes(m))) return text;
  let out = '';
  let index = 0;
  while (index < text.length) {
    const marker = MARKER_WORDS.find(
      (m) => text.startsWith(m, index) && isMarkerAt(text, index, m),
    );
    if (!marker) {
      out += text[index];
      index++;
    } else {
      out += SEGMENT_BOUNDARY;
      index += marker.length;
    }
  }
  return out;
}

/** 把条目名切成适合站点搜索的片段。 */
export function splitForSearch(input: string): string[] {
  const marked = replaceMarkers(input);
  let out = '';
  let nonSpecialCount = 0;
  let canProcess = false;

  for (const ch of marked) {
    if (ch === SEGMENT_BOUNDARY) {
      out += ch;
      continue;
    }
    if (SPECIAL_CHARS.has(ch)) {
      if (nonSpecialCount === 0) {
        out += SEGMENT_BOUNDARY;
      } else if (canProcess || BRACKET_CHARS.has(ch)) {
        out += SEGMENT_BOUNDARY;
      } else {
        out += ch;
      }
    } else {
      out += ch;
      if (ch !== ' ' && ch !== '\t' && ch !== '\u3000') {
        nonSpecialCount++;
        if (!canProcess && nonSpecialCount >= 2) canProcess = true;
      }
    }
  }

  return out
    .split(SEGMENT_BOUNDARY)
    .map((segment) => segment.trim().replace(/[ \t\u3000]+/g, ' '))
    .filter(Boolean);
}

function isLatinWord(word: string): boolean {
  return /^[A-Za-z0-9\u00C0-\u024F]+$/.test(word);
}

function latinRun(words: string[], start: number): string {
  let end = start + 1;
  while (end < words.length && isLatinWord(words[end]) && !SUFFIX_WORD_RE.test(words[end])) {
    end++;
  }
  const stoppedBySuffix = end < words.length && isLatinWord(words[end]);
  if (stoppedBySuffix && end - start > 1 && words[end - 1].toLowerCase() === 'the') {
    end--;
  }
  return words.slice(start, end).join(' ');
}

function getFirstWord(segments: string[]): string {
  let prefix: string | null = null;
  for (const segment of segments) {
    const words = segment.split(/[ \t\u3000]+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (prefix !== null && (word.length < 2 || SUFFIX_WORD_RE.test(word))) return prefix;
      if (isLatinWord(word)) return word.length < 4 ? latinRun(words, i) : word;
      if (word.length >= 2) return word;
      prefix = word;
    }
  }
  return prefix ?? '';
}

export interface SearchKeywordOptions {
  removeSpecial?: boolean;
  useOnlyFirstWord?: boolean;
}

export function getSearchKeyword(subjectName: string, options: SearchKeywordOptions = {}): string {
  const { removeSpecial = true, useOnlyFirstWord = true } = options;
  const name = subjectName.trim();
  if (!removeSpecial) {
    if (!useOnlyFirstWord) return name;
    return name.split(/[ \t\u3000]+/).find(Boolean) ?? '';
  }
  const segments = splitForSearch(name);
  return useOnlyFirstWord ? getFirstWord(segments) : segments.join(' ');
}

export function getSearchConfigFlags(config: SearchConfig): {
  useOnlyFirstWord: boolean;
  removeSpecial: boolean;
} {
  return {
    useOnlyFirstWord:
      config.autoMatch?.searchUseOnlyFirstWord ?? config.searchUseOnlyFirstWord ?? true,
    removeSpecial: config.autoMatch?.searchRemoveSpecial ?? config.searchRemoveSpecial ?? true,
  };
}

export function buildSearchUrl(config: SearchConfig, keyword: string): string {
  const { useOnlyFirstWord, removeSpecial } = getSearchConfigFlags(config);
  const word = getSearchKeyword(keyword, { useOnlyFirstWord, removeSpecial }) || keyword.trim();
  const encoded = encodeURIComponent(word);
  if (config.searchUrl.includes('{keyword}')) {
    return config.searchUrl.split('{keyword}').join(encoded);
  }
  return config.searchUrl;
}

/* -------------------------------------------------------------------------- */
/* URL 解析                                                                    */
/* -------------------------------------------------------------------------- */

export function guessBaseUrl(searchUrl: string): string {
  try {
    const url = new URL(searchUrl);
    return `${url.origin}/`;
  } catch {
    return searchUrl.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
  }
}

function finalBaseUrl(config: SearchConfig, searchUrl: string): string {
  const raw = config.rawBaseUrl?.trim();
  const base = raw || guessBaseUrl(searchUrl);
  return base.endsWith('/') ? base : `${base}/`;
}

function applyLinkTemplate(template: string | undefined, rawHref: string): string {
  if (!template || !template.trim()) return rawHref;
  return template.split('{value}').join(rawHref);
}

function resolveHttpUrl(href: string, base: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.href;
  } catch {
    return null;
  }
}

function textOf(el: Element | null | undefined): string {
  return el?.textContent?.replace(/\s+/g, ' ').trim() || '';
}

function hrefOf(el: Element | null | undefined): string {
  if (!el) return '';
  const direct = el.getAttribute('href');
  if (direct?.trim()) return direct.trim();
  const inner = el.querySelector('a[href]');
  if (inner) return inner.getAttribute('href')?.trim() || '';
  const closest = el.closest('a[href]');
  return closest?.getAttribute('href')?.trim() || '';
}

/* -------------------------------------------------------------------------- */
/* 搜索结果解析                                                                */
/* -------------------------------------------------------------------------- */

export function parseSearchResults(
  doc: Document,
  config: SearchConfig,
  sourceName: string,
  sourceTier: number,
  searchUrl: string,
): VideoSourceResult[] {
  const base = finalBaseUrl(config, searchUrl);
  const results: VideoSourceResult[] = [];
  const seen = new Set<string>();

  const format = config.subjectFormatId || 'a';
  if (format === 'json-path-indexed') return [];

  const tryFormatA = () => {
    const cfg = config.selectorSubjectFormatA;
    if (!cfg?.selectLists) return;
    doc.querySelectorAll(cfg.selectLists).forEach((el) => {
      const titleAttr = el.getAttribute('title')?.trim() || '';
      const name = titleAttr || textOf(el);
      const rawHref = hrefOf(el);
      const href = applyLinkTemplate(cfg.linkTemplate, rawHref);
      const url = resolveHttpUrl(href, base);
      if (!url || seen.has(url)) return;
      seen.add(url);
      results.push({ sourceName, sourceTier, title: name || url, url });
    });
  };

  const tryIndexed = () => {
    const cfg = config.selectorSubjectFormatIndexed;
    if (!cfg?.selectNames || !cfg?.selectLinks) return;
    const names = Array.from(doc.querySelectorAll(cfg.selectNames))
      .map((el) => textOf(el))
      .filter(Boolean);
    const links = Array.from(doc.querySelectorAll(cfg.selectLinks))
      .map((el) => el.getAttribute('href')?.trim() || '')
      .filter(Boolean);
    const count = Math.min(names.length, links.length);
    for (let i = 0; i < count; i++) {
      const href = applyLinkTemplate(cfg.linkTemplate, links[i]);
      const url = resolveHttpUrl(href, base);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      results.push({ sourceName, sourceTier, title: names[i] || url, url });
    }
  };

  if (format === 'a') {
    tryFormatA();
    if (results.length === 0) tryIndexed();
  } else if (format === 'indexed') {
    tryIndexed();
    if (results.length === 0) tryFormatA();
  } else if (config.selectorSubjectFormatA) {
    tryFormatA();
  } else {
    tryIndexed();
  }

  return results.slice(0, MAX_SEARCH_RESULTS);
}

export function parseJsonSearchResults(
  text: string,
  config: SearchConfig,
  sourceName: string,
  sourceTier: number,
  searchUrl: string,
): VideoSourceResult[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }

  const cfg = config.selectorSubjectFormatJsonPathIndexed;
  if (!cfg?.selectLinks || !cfg?.selectNames) return [];

  const links = selectStringList(json, cfg.selectLinks);
  const names = selectStringList(json, cfg.selectNames);
  const base = finalBaseUrl(config, searchUrl);
  const results: VideoSourceResult[] = [];
  const seen = new Set<string>();
  const count = Math.min(links.length, names.length);

  for (let i = 0; i < count; i++) {
    const href = applyLinkTemplate(cfg.linkTemplate, links[i]);
    const url = resolveHttpUrl(href, base);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    results.push({ sourceName, sourceTier, title: names[i] || url, url });
  }

  return results.slice(0, MAX_SEARCH_RESULTS);
}

/* -------------------------------------------------------------------------- */
/* 剧集解析                                                                    */
/* -------------------------------------------------------------------------- */

function normalizeChannelFormat(format: string | undefined): 'index-grouped' | 'no-channel' {
  const value = (format || '').toLowerCase().replace(/[_\s]/g, '-');
  if (value === 'index-grouped' || value === 'flattened' || value === 'indexgrouped') {
    return 'index-grouped';
  }
  return 'no-channel';
}

function isPossiblyMovie(title: string): boolean {
  if (title === '正片' || title === '高清版') return true;
  return /(2160P|1440P|2K|4K|1080P|720P)/i.test(title);
}

function normalizeSort(raw: string, title: string, fallbackIndex: number): string {
  const trimmed = raw.trim();
  if (!trimmed) return String(fallbackIndex + 1);

  const numeric = trimmed.match(/^0*(\d+(?:\.\d+)?)$/);
  if (numeric) return numeric[1];

  // 特殊剧场版/正片：没有集号时按第 1 集处理
  if (isPossiblyMovie(title)) return '1';

  return trimmed;
}

export function parseEpisodeSort(
  title: string,
  pattern: string | undefined,
  fallbackIndex: number,
): string {
  const effectivePattern = pattern === undefined ? DEFAULT_EPISODE_SORT_PATTERN : pattern;
  if (!effectivePattern) return normalizeSort(title, title, fallbackIndex);

  const regex = compileRegex(effectivePattern);
  if (!regex) return normalizeSort(title, title, fallbackIndex);

  const match = regex.exec(title);
  if (!match) {
    // 与 Animeko 一致：未匹配到正则时，整个名称就是集号文本
    return normalizeSort(title, title, fallbackIndex);
  }
  const ep = match.groups?.ep;
  const raw = ep !== undefined && ep !== '' ? ep : match[1] !== undefined ? match[1] : title;
  return normalizeSort(raw, title, fallbackIndex);
}

function parseEpisodeElements(
  elements: Element[],
  links: string[] | null,
  detailBaseUrl: string,
  matchSortPattern: string | undefined,
  channel: string | undefined,
): VideoEpisode[] {
  const episodes: VideoEpisode[] = [];
  const seen = new Set<string>();

  elements.forEach((el, index) => {
    const rawHref = links?.[index] || hrefOf(el);
    const url = resolveHttpUrl(rawHref, detailBaseUrl);
    if (!url) return;
    const dedupeKey = `${channel ?? ''}\u0000${url}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    const title = textOf(el) || el.getAttribute('title')?.trim() || '';
    const sort = parseEpisodeSort(title, matchSortPattern, index);
    episodes.push({
      title: title || `第 ${sort} 集`,
      url,
      sort,
      ...(channel ? { channel } : {}),
    });
  });

  return episodes;
}

function collectLinks(root: ParentNode, selector: string | undefined): string[] | null {
  if (!selector || !selector.trim()) return null;
  return Array.from(root.querySelectorAll(selector))
    .map((el) => el.getAttribute('href')?.trim() || '')
    .filter(Boolean);
}

export function parseEpisodes(doc: Document, config: SearchConfig, detailUrl: string): VideoEpisode[] {
  let detailBaseUrl: string;
  try {
    detailBaseUrl = new URL('.', detailUrl).href;
  } catch {
    return [];
  }

  const format = normalizeChannelFormat(config.channelFormatId);
  let episodes: VideoEpisode[] = [];

  if (format === 'index-grouped') {
    const cfg = config.selectorChannelFormatFlattened;
    if (
      cfg?.selectChannelNames &&
      cfg.selectEpisodeLists &&
      cfg.selectEpisodesFromList
    ) {
      const channelNameRegex = cfg.matchChannelName
        ? compileRegex(cfg.matchChannelName)
        : null;

      const channelLabels = Array.from(doc.querySelectorAll(cfg.selectChannelNames)).map((el) => {
        const text = textOf(el);
        if (!text) return null;
        if (!cfg.matchChannelName) return text;
        if (!channelNameRegex) return text;
        return findNamedGroupOrText(channelNameRegex, text, 'ch');
      });

      const lists = Array.from(doc.querySelectorAll(cfg.selectEpisodeLists));
      const count = Math.min(lists.length, channelLabels.length);

      for (let i = 0; i < count; i++) {
        const channel = channelLabels[i];
        if (!channel) continue;
        const list = lists[i];
        const links = collectLinks(list, cfg.selectEpisodeLinksFromList);
        const epElements = Array.from(list.querySelectorAll(cfg.selectEpisodesFromList));
        episodes.push(
          ...parseEpisodeElements(
            epElements,
            links,
            detailBaseUrl,
            cfg.matchEpisodeSortFromName,
            channel,
          ),
        );
      }
    }
  }

  if (episodes.length === 0) {
    const cfg = config.selectorChannelFormatNoChannel;
    if (cfg?.selectEpisodes) {
      const links = collectLinks(doc, cfg.selectEpisodeLinks);
      const epElements = Array.from(doc.querySelectorAll(cfg.selectEpisodes));
      episodes = parseEpisodeElements(
        epElements,
        links,
        detailBaseUrl,
        cfg.matchEpisodeSortFromName,
        undefined,
      );
    }
  }

  return episodes;
}
