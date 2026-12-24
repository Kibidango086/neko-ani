import { matchesEpisode } from '../../src/shared/bt.js';

export type BtSourceId = 'mikan' | 'dmhy';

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

export const WEBTORRENT_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.files.fm:7073/announce',
];

const PUBLIC_TRACKERS = [
  ...WEBTORRENT_TRACKERS,
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  'http://tracker.opentrackr.org:1337/announce',
];

function decodeXml(input: string): string {
  let text = input.trim();
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(text);
  if (cdata) text = cdata[1];
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code: string) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/&amp;/g, '&')
    .trim();
}

function stripHtml(input: string): string {
  return decodeXml(input)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tagValue(block: string, tag: string): string | undefined {
  const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = regex.exec(block);
  return match ? decodeXml(match[1]) : undefined;
}

function enclosureUrl(block: string): string | undefined {
  const match = /<enclosure\b[^>]*\burl\s*=\s*["']([^"']+)["'][^>]*>/i.exec(block);
  return match ? decodeXml(match[1]) : undefined;
}

function enclosureLength(block: string): number | undefined {
  const match = /<enclosure\b[^>]*\blength\s*=\s*["'](\d+)["'][^>]*>/i.exec(block);
  if (!match) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) && value >= 1024 ? value : undefined;
}

function parseSize(text: string): number | undefined {
  const match = /(\d+(?:\.\d+)?)\s*(TB|GB|MB|KB)/i.exec(text);
  if (!match) return undefined;
  const value = Number(match[1]);
  const unit = match[2].toUpperCase();
  const factor: Record<string, number> = {
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
    TB: 1024 ** 4,
  };
  return Math.round(value * (factor[unit] ?? 1));
}

function extractInfoHash(text: string): string | undefined {
  const btih = /btih:([a-zA-Z0-9]{32,40})/i.exec(text);
  if (btih) return btih[1].toLowerCase();
  const hex40 = /\/([a-fA-F0-9]{40})(?:\.torrent)?(?:$|[?#/])/.exec(text);
  if (hex40) return hex40[1].toLowerCase();
  return undefined;
}

export function buildMagnet(
  infoHash: string,
  title: string,
  extraTrackers: string[] = [],
): string {
  // 注意：xt 中的 urn:btih: 不能百分号编码，否则 parse-torrent 会报 Invalid torrent identifier
  const parts = [`xt=urn:btih:${infoHash}`, `dn=${encodeURIComponent(title)}`];
  const seen = new Set<string>();
  for (const tracker of [...PUBLIC_TRACKERS, ...extraTrackers]) {
    if (!tracker || seen.has(tracker)) continue;
    seen.add(tracker);
    parts.push(`tr=${encodeURIComponent(tracker)}`);
  }
  return `magnet:?${parts.join('&')}`;
}

function ensureWebTorrentTrackers(magnet: string): string {
  const missing = WEBTORRENT_TRACKERS.filter(
    (tracker) => !magnet.includes(encodeURIComponent(tracker)) && !magnet.includes(tracker),
  );
  if (missing.length === 0) return magnet;
  return `${magnet}${missing.map((t) => `&tr=${encodeURIComponent(t)}`).join('')}`;
}

function normalizeDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const time = Date.parse(raw);
  return Number.isFinite(time) ? new Date(time).toISOString() : raw;
}

export function parseRssItems(xml: string, source: BtSourceId): BtSearchItem[] {
  const items: BtSearchItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = tagValue(block, 'title');
    if (!title) continue;
    const link = tagValue(block, 'link');
    const enclosure = enclosureUrl(block);
    const descriptionRaw = tagValue(block, 'description') ?? '';
    const description = stripHtml(descriptionRaw).slice(0, 400);
    const pubDate = normalizeDate(tagValue(block, 'pubDate'));

    let magnet = '';
    let torrentUrl: string | undefined;
    let infoHash: string | undefined;

    if (enclosure?.startsWith('magnet:')) {
      magnet = ensureWebTorrentTrackers(enclosure);
      infoHash = extractInfoHash(magnet) ?? undefined;
    } else if (enclosure) {
      torrentUrl = enclosure;
      infoHash = extractInfoHash(enclosure) ?? (link ? extractInfoHash(link) : undefined);
      if (infoHash) magnet = buildMagnet(infoHash, title);
    } else if (link) {
      infoHash = extractInfoHash(link);
      if (infoHash) magnet = buildMagnet(infoHash, title);
    }

    if (!magnet || !infoHash) continue;

    const sizeBytes =
      enclosureLength(block) ??
      parseSize(descriptionRaw) ??
      parseSize(title);

    items.push({
      id: `${source}-${infoHash}`,
      title,
      source,
      magnet,
      torrentUrl,
      pageUrl: link,
      sizeBytes,
      pubDate,
      description,
    });
  }

  items.sort((a, b) => (Date.parse(b.pubDate ?? '') || 0) - (Date.parse(a.pubDate ?? '') || 0));
  return items.slice(0, 40);
}

const FEED_URLS: Record<BtSourceId, (keyword: string) => string> = {
  mikan: (keyword) =>
    `https://mikanani.me/RSS/Search?searchstr=${encodeURIComponent(keyword)}`,
  dmhy: (keyword) =>
    `https://dmhy.org/topics/rss/rss.xml?keyword=${encodeURIComponent(keyword)}`,
};

const FEED_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

async function fetchFeed(url: string): Promise<BtSearchItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': FEED_UA,
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const xml = await response.text();
    return parseRssItems(xml, url.includes('mikanani') ? 'mikan' : 'dmhy');
  } finally {
    clearTimeout(timer);
  }
}

export async function searchBtFeeds(
  keyword: string,
  sources: BtSourceId[],
): Promise<{ items: BtSearchItem[]; errors: string[] }> {
  const errors: string[] = [];
  const results = await Promise.allSettled(
    sources.map(async (source) => {
      try {
        return await fetchFeed(FEED_URLS[source](keyword));
      } catch (error) {
        errors.push(
          `${source === 'mikan' ? '蜜柑计划' : '动漫花园'}：${error instanceof Error ? error.message : String(error)}`,
        );
        return [] as BtSearchItem[];
      }
    }),
  );

  const merged: BtSearchItem[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const item of result.value) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
  }
  merged.sort((a, b) => (Date.parse(b.pubDate ?? '') || 0) - (Date.parse(a.pubDate ?? '') || 0));
  return { items: merged.slice(0, 60), errors };
}

/** 按集数过滤 BT 结果；没有匹配时返回原列表并标记 matched=false。 */
export function filterItemsByEpisode(
  items: BtSearchItem[],
  episode: number,
): { items: BtSearchItem[]; matched: boolean } {
  const matched = items.filter((item) => matchesEpisode(item.title, episode));
  if (matched.length === 0) return { items, matched: false };
  return { items: matched, matched: true };
}
