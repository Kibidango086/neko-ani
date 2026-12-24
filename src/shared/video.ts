/** 视频地址 / 页面解析相关的纯函数（前端与 Serverless 共用）。 */
import { compileRegex, extractRegexValue } from './regex.js';

export function cleanVideoUrl(input: string): string {
  if (!input) return '';
  let url = input.trim().replace(/\\\//g, '/').replace(/&amp;/g, '&');

  // 处理 "https://a.com/?url=https://b.com/x.m3u8" 这类嵌套地址：取最后一个 http(s)
  const sliceLastHttp = (value: string): string => {
    const matches = Array.from(value.matchAll(/https?:\/\//g));
    if (matches.length > 1) {
      const last = matches[matches.length - 1];
      if (last.index !== undefined) return value.slice(last.index);
    }
    return value;
  };
  url = sliceLastHttp(url);

  // 百分号编码的 URL（如 url=https%3A%2F%2F...）
  if (!/^https?:\/\//i.test(url) && /%3a%2f%2f/i.test(url)) {
    try {
      url = sliceLastHttp(decodeURIComponent(url));
    } catch {
      /* ignore */
    }
  }

  // 去掉首尾的引号、括号、转义符
  url = url
    .replace(/^["'\\]+/g, '')
    .replace(/["'\\]+$/g, '')
    .replace(/[)\]},;]+$/g, '');

  // 常见 JSON unicode 转义
  url = url.replace(/\\u002f/gi, '/').replace(/\\u0026/gi, '&');

  return url;
}

/** 从文本中提取所有 http(s) URL（会先还原 JSON 转义）。 */
export function extractHttpUrlsFromText(text: string): string[] {
  const normalized = text
    .replace(/\\\//g, '/')
    .replace(/\\u002f/gi, '/')
    .replace(/\\u0026/gi, '&');
  const urls: string[] = [];
  const seen = new Set<string>();
  const regex = /https?:\/\/[^\s"'<>\\]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    const cleaned = cleanVideoUrl(match[0]);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    urls.push(cleaned);
  }
  return urls;
}

/** 用配置中的正则去匹配一个完整 URL（Animeko matchWebVideo 语义）。 */
export function matchUrlByPattern(url: string, pattern: string | undefined): string | null {
  if (!pattern) return null;
  const regex = compileRegex(pattern, 'i');
  if (!regex) return null;
  const cleaned = cleanVideoUrl(url);
  const match = regex.exec(cleaned) ?? regex.exec(url);
  if (!match) return null;
  const candidate = match.groups?.v ?? (match[1] && /^https?:\/\//i.test(match[1]) ? match[1] : cleaned);
  const cleanedCandidate = cleanVideoUrl(candidate);
  return /^https?:\/\//i.test(cleanedCandidate) ? cleanedCandidate : null;
}

/** 在 HTML 中找视频地址：直接匹配 + 提取 URL 后逐个匹配（兼容 ^...$ 锚定正则）。 */
export function findVideoUrlInHtml(html: string, pattern: string | undefined): string | null {
  if (!html || !pattern) return null;
  const regex = compileRegex(pattern, 'i');
  if (!regex) return null;

  const direct = extractRegexValue(regex, html, ['v']);
  if (direct) {
    const cleaned = cleanVideoUrl(direct);
    if (/^https?:\/\//i.test(cleaned)) return cleaned;
  }

  for (const candidate of extractHttpUrlsFromText(html)) {
    const matched = matchUrlByPattern(candidate, pattern);
    if (matched) return matched;
  }
  return null;
}

export function findUrlInHtml(html: string, regexStr: string): string | null {
  if (!html || !regexStr) return null;
  const regex = compileRegex(regexStr, 'i');
  if (!regex) return null;
  const match = regex.exec(html);
  if (!match) return null;
  const candidate = match.groups?.v ?? match[1] ?? match[0];
  if (!candidate) return null;
  const cleaned = cleanVideoUrl(candidate);
  return /^https?:\/\//i.test(cleaned) ? cleaned : null;
}

/** 解析 <video src> / <source src> 等媒体标签地址。 */
export function extractMediaTagUrls(html: string, baseUrl: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const regex = /<(?:video|source|embed)\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const raw = match[1].replace(/&amp;/g, '&');
    try {
      const resolved = new URL(raw, baseUrl).href;
      const cleaned = cleanVideoUrl(resolved);
      if (/^https?:\/\//i.test(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        urls.push(cleaned);
      }
    } catch {
      /* ignore */
    }
  }
  return urls;
}

function jsPercentDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    /* fallthrough：处理非 UTF-8 的 %XX / %uXXXX */
  }
  return value
    .replace(/%u([0-9a-fA-F]{4})/g, (_m, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/%([0-9a-fA-F]{2})/g, (_m, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function decodeBase64(value: string): string | null {
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    if (typeof atob === 'function') return atob(padded);
    // 极少数环境没有 atob（理论上不会发生在浏览器 / Node 20+）
    return null;
  } catch {
    return null;
  }
}

/**
 * 解析 macCMS 播放页中的 `player_xxxx` JSON，并解码常见加密方式：
 * - encrypt=0：明文
 * - encrypt=1：unescape
 * - encrypt=2：base64 + unescape（很常见的 mp4/m3u8 直链）
 * - encrypt=3：站点自定义加密，需要浏览器执行 JS（返回 null）
 */
function extractBalancedObject(text: string, start: number): string | null {
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export function extractMacCmsVideoUrl(html: string): string | null {
  const assignRegex = /player_[a-zA-Z0-9]+\s*=\s*\{/g;
  let jsonText: string | null = null;
  let assign: RegExpExecArray | null;
  while ((assign = assignRegex.exec(html)) !== null) {
    const start = html.indexOf('{', assign.index);
    if (start < 0) continue;
    const candidate = extractBalancedObject(html, start);
    if (candidate) {
      jsonText = candidate;
      break;
    }
  }
  if (!jsonText) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof data.url !== 'string' || !data.url.trim()) return null;

  const encrypt = Number(data.encrypt ?? 0);
  let raw = data.url.trim();

  if (encrypt === 1) {
    raw = jsPercentDecode(raw);
  } else if (encrypt === 2) {
    const decoded = decodeBase64(raw);
    if (!decoded) return null;
    raw = jsPercentDecode(decoded);
  } else if (encrypt !== 0) {
    return null;
  }

  const cleaned = cleanVideoUrl(raw);
  return /^https?:\/\//i.test(cleaned) ? cleaned : null;
}

export function isLikelyVideoUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  const lower = url.toLowerCase().split('#')[0];
  return (
    lower.includes('.m3u8') ||
    lower.includes('.mp4') ||
    lower.includes('.flv') ||
    lower.includes('.m4v') ||
    lower.includes('.webm') ||
    lower.includes('.mkv') ||
    lower.includes('.mpd')
  );
}

/** 给候选地址打分：m3u8 优先，其次 mp4，忽略 .ts 分片。 */
export function scoreVideoUrl(url: string): number {
  const lower = url.toLowerCase();
  if (lower.includes('.ts') && !lower.includes('.m3u8')) return -1;
  if (lower.includes('.m3u8')) return 3;
  if (lower.includes('.mp4') || lower.includes('.m4v')) return 2;
  if (lower.includes('.flv') || lower.includes('.webm') || lower.includes('.mkv')) return 1;
  return -1;
}

export function chooseBestVideoUrl(urls: readonly string[]): string | null {
  let best: string | null = null;
  let bestScore = 0;
  for (const raw of urls) {
    if (!raw) continue;
    const url = cleanVideoUrl(raw);
    if (!/^https?:\/\//i.test(url)) continue;
    const score = scoreVideoUrl(url);
    if (score > bestScore) {
      best = url;
      bestScore = score;
    }
  }
  return best;
}

export function extractIframeUrls(html: string, baseUrl: string): string[] {
  const urls: string[] = [];
  const regex = /<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      const resolved = new URL(match[1].replace(/&amp;/g, '&'), baseUrl).href;
      if (/^https?:\/\//i.test(resolved) && !urls.includes(resolved)) urls.push(resolved);
    } catch {
      /* ignore invalid iframe url */
    }
  }
  return urls;
}

/** 判断主机名是否指向内网/本机（用于服务端 SSRF 防护）。 */
export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === '::1' || host === '::') return true;

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  // IPv6 unique local / link local
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
  return false;
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    return !isPrivateHostname(url.hostname);
  } catch {
    return false;
  }
}

/** 检测流类型：HLS 或原生直链。 */
export function detectStreamType(url: string): 'hls' | 'native' {
  const lower = url.toLowerCase().split('#')[0];
  if (lower.includes('.m3u8')) return 'hls';
  if (
    lower.includes('.mp4') ||
    lower.includes('.m4v') ||
    lower.includes('.webm') ||
    lower.includes('.flv') ||
    lower.includes('.mkv')
  ) {
    return 'native';
  }
  // 没有明确后缀时，包含 playlist 的视为 HLS
  return lower.includes('playlist') ? 'hls' : 'native';
}

/** 将 Bangumi 图片地址升级到 https，避免混合内容。 */
export function toHttpsUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('//')) return `https:${url}`;
  return url.replace(/^http:\/\//i, 'https://');
}
