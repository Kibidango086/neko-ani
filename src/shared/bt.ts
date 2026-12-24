/** BT 标题 / 文件名的集数识别与文件选择（API 与前端共用）。 */

function sanitize(text: string): string {
  return text
    .replace(/\b\d{3,4}[pi]\b/gi, ' ')
    .replace(/\b\d{1,2}[- ]?bit\b/gi, ' ')
    .replace(/\bx26[45]\b/gi, ' ')
    .replace(/\b(?:hevc|avc|av1|opus|flac|aac|bdrip|webrip|web-dl)\b/gi, ' ');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 判断标题是否指向某一集（支持 第01集 / 01 / E01 / 01-28 区间 / 01v2）。 */
export function matchesEpisode(text: string, episode: number): boolean {
  if (!text || !Number.isInteger(episode) || episode <= 0) return false;
  const ep = String(episode);
  const clean = sanitize(text);

  // 第 01 集 / 第01话
  if (new RegExp(`第\\s*0*${escapeRegex(ep)}\\s*[话集話]`).test(clean)) return true;

  // 区间：01-28、01~28、01–28（避免把年份区间当集数）
  const rangeRegex = /(?:^|[^\d])0*(\d{1,3})\s*[-~–—]\s*0*(\d{1,3})(?:[^\d]|$)/g;
  let range: RegExpExecArray | null;
  while ((range = rangeRegex.exec(clean)) !== null) {
    const start = Number(range[1]);
    const end = Number(range[2]);
    if (start <= episode && episode <= end) return true;
  }

  // E01 / EP01
  if (new RegExp(`\\bEP?\\s*0*${escapeRegex(ep)}(?:v\\d)?\\b`, 'i').test(clean)) return true;

  // 独立数字：01 / 1 / 01v2
  const singleRegex = new RegExp(`(?:^|[^\\d])0*${escapeRegex(ep)}(?:v\\d)?(?:[^\\d]|$)`);
  if (singleRegex.test(clean)) return true;

  return false;
}

/** 从标题 / 文件名中提取最可能的集数。 */
export function extractEpisodeNumber(text: string): number | null {
  if (!text) return null;
  const clean = sanitize(text);

  const named = /第\s*0*(\d{1,4})\s*[话集話]/.exec(clean);
  if (named) return Number(named[1]);

  const prefixed = /\bEP?\s*0*(\d{1,4})(?:v\d)?\b/i.exec(clean);
  if (prefixed) return Number(prefixed[1]);

  const bracketed = /[[【(]\s*0*(\d{1,4})(?:v\d)?\s*[\])】]/.exec(clean);
  if (bracketed) return Number(bracketed[1]);

  const trailing = /[-_\s]0*(\d{1,4})(?:v\d)?(?:\.\w+)?$/.exec(clean);
  if (trailing) return Number(trailing[1]);

  const standalone = /(?:^|[^\d])0*(\d{1,3})(?:v\d)?(?:[^\d]|$)/.exec(clean);
  if (standalone) return Number(standalone[1]);

  return null;
}

export interface BtFileLike {
  name: string;
  length: number;
}

const VIDEO_EXT = /\.(mp4|m4v|webm|mkv|mov|avi|ts)$/i;
const PREFERRED_EXT = /\.(mp4|m4v|webm)$/i;

/** 过滤并排序可播放视频文件：优先 MP4/WebM，其次按集数、大小。 */
export function listVideoFiles<T extends BtFileLike>(files: T[]): T[] {
  const videos = files.filter((file) => VIDEO_EXT.test(file.name));
  const pool = videos.length > 0 ? videos : files;
  return [...pool].sort((a, b) => {
    const aPreferred = PREFERRED_EXT.test(a.name) ? 0 : 1;
    const bPreferred = PREFERRED_EXT.test(b.name) ? 0 : 1;
    if (aPreferred !== bPreferred) return aPreferred - bPreferred;
    const aEp = extractEpisodeNumber(a.name);
    const bEp = extractEpisodeNumber(b.name);
    if (aEp != null && bEp != null && aEp !== bEp) return aEp - bEp;
    return b.length - a.length;
  });
}

/** 按集数选择文件；没有匹配时优先 MP4/WebM，再退回最大文件。 */
export function pickFileForEpisode<T extends BtFileLike>(
  files: T[],
  episode?: number,
): T | undefined {
  const pool = listVideoFiles(files);
  if (pool.length === 0) return undefined;
  if (episode != null) {
    const matched = pool.find((file) => matchesEpisode(file.name, episode));
    if (matched) return matched;
  }
  const preferred = pool.find((file) => PREFERRED_EXT.test(file.name));
  return preferred ?? pool[0];
}
