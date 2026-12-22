import { AppError } from '../../src/shared/errors.js';
import type { ExtractDebugInfo, MatchVideoConfig } from '../../src/shared/types.js';
import {
  chooseBestVideoUrl,
  cleanVideoUrl,
  extractHttpUrlsFromText,
  extractIframeUrls,
  extractMacCmsVideoUrl,
  extractMediaTagUrls,
  findVideoUrlInHtml,
  isLikelyVideoUrl,
  isSafeHttpUrl,
  matchUrlByPattern,
  scoreVideoUrl,
} from '../../src/shared/video.js';
import { compileRegex, sanitizeRegexPattern } from '../../src/shared/regex.js';
import { smartBrowserExtract } from './browserless.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

export interface ExtractRequest {
  episodeUrl: string;
  matchVideo: MatchVideoConfig;
  userAgent?: string;
  browserlessKey?: string;
}

export interface ExtractResult {
  videoUrl: string | null;
  debug: ExtractDebugInfo;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new AppError('validation', `${field} 必须是字符串`);
  if (value.length > maxLength) throw new AppError('validation', `${field} 过长`);
  return value;
}

function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw new AppError('validation', `${field} 必须是布尔值`);
  return value;
}

function optionalNumber(value: unknown, field: string, min: number, max: number): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AppError('validation', `${field} 必须是数字`);
  }
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/** 校验并归一化 /api/extract-video 请求体。 */
export function validateExtractRequest(body: unknown): ExtractRequest {
  if (!isRecord(body)) throw new AppError('validation', '请求体必须是 JSON 对象');

  const episodeUrl = optionalString(body.episodeUrl, 'episodeUrl', 2048);
  if (!episodeUrl) throw new AppError('validation', '缺少 episodeUrl');
  if (!isSafeHttpUrl(episodeUrl)) {
    throw new AppError('validation', 'episodeUrl 必须是公网 http(s) 地址');
  }

  const rawMatch = body.matchVideo === undefined ? {} : body.matchVideo;
  if (!isRecord(rawMatch)) throw new AppError('validation', 'matchVideo 必须是对象');

  const rawHeaders = rawMatch.addHeadersToVideo;
  if (rawHeaders !== undefined && !isRecord(rawHeaders)) {
    throw new AppError('validation', 'matchVideo.addHeadersToVideo 必须是对象');
  }

  const matchVideo: MatchVideoConfig = {
    enableNestedUrl: optionalBoolean(rawMatch.enableNestedUrl, 'matchVideo.enableNestedUrl'),
    matchNestedUrl: optionalString(rawMatch.matchNestedUrl, 'matchVideo.matchNestedUrl', 2000),
    matchVideoUrl: optionalString(rawMatch.matchVideoUrl, 'matchVideo.matchVideoUrl', 2000),
    cookies: optionalString(rawMatch.cookies, 'matchVideo.cookies', 4000),
    addHeadersToVideo: isRecord(rawHeaders)
      ? {
          referer: optionalString(rawHeaders.referer, 'matchVideo.addHeadersToVideo.referer', 1000),
          userAgent: optionalString(
            rawHeaders.userAgent,
            'matchVideo.addHeadersToVideo.userAgent',
            500,
          ),
        }
      : undefined,
    scanDomMediaUrls: optionalBoolean(rawMatch.scanDomMediaUrls, 'matchVideo.scanDomMediaUrls'),
    scanInlineScriptUrls: optionalBoolean(
      rawMatch.scanInlineScriptUrls,
      'matchVideo.scanInlineScriptUrls',
    ),
    useBrowserRender: optionalBoolean(rawMatch.useBrowserRender, 'matchVideo.useBrowserRender'),
    forceBrowserFirst: optionalBoolean(rawMatch.forceBrowserFirst, 'matchVideo.forceBrowserFirst'),
    waitForSelector: optionalString(rawMatch.waitForSelector, 'matchVideo.waitForSelector', 500),
    waitMs: optionalNumber(rawMatch.waitMs, 'matchVideo.waitMs', 0, 15000),
    timeout: optionalNumber(rawMatch.timeout, 'matchVideo.timeout', 3000, 35000),
    captureNetworkPattern: optionalString(
      rawMatch.captureNetworkPattern,
      'matchVideo.captureNetworkPattern',
      2000,
    ),
    extractFunction: optionalString(rawMatch.extractFunction, 'matchVideo.extractFunction', 20000),
  };

  const userAgent = optionalString(body.userAgent, 'userAgent', 500);
  const browserlessKey = optionalString(body.browserlessKey, 'browserlessKey', 300);
  return { episodeUrl, matchVideo, userAgent, browserlessKey };
}

interface FetchedPage {
  html: string;
  finalUrl: string;
}

async function fetchPage(
  url: string,
  matchVideo: MatchVideoConfig,
  userAgent: string | undefined,
  timeoutMs: number,
  debug: ExtractDebugInfo,
  label: string,
): Promise<FetchedPage | null> {
  if (!isSafeHttpUrl(url)) {
    debug.steps.push({ label: `${label}:blocked`, data: url });
    return null;
  }
  const headers: Record<string, string> = {
    'User-Agent': userAgent || matchVideo.addHeadersToVideo?.userAgent || USER_AGENT,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };
  if (matchVideo.cookies) headers.Cookie = matchVideo.cookies;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let currentUrl = url;
    let currentHeaders = { ...headers };
    // 手动跟随重定向，逐跳校验目标地址，避免被重定向到内网
    for (let hop = 0; hop < 3; hop++) {
      const response = await fetch(currentUrl, {
        headers: currentHeaders,
        redirect: 'manual',
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          debug.steps.push({ label: `${label}:redirect-missing`, data: response.status });
          return null;
        }
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).href;
        } catch {
          return null;
        }
        if (!isSafeHttpUrl(nextUrl)) {
          debug.steps.push({ label: `${label}:redirect-blocked`, data: nextUrl });
          return null;
        }
        // 跨域重定向时不携带 Cookie
        if (new URL(nextUrl).hostname !== new URL(currentUrl).hostname) {
          currentHeaders = { ...currentHeaders };
          delete currentHeaders.Cookie;
        }
        currentUrl = nextUrl;
        continue;
      }
      if (!response.ok) {
        debug.steps.push({ label: `${label}:http`, data: response.status });
        return null;
      }
      const html = await response.text();
      return { html, finalUrl: response.url || currentUrl };
    }
    debug.steps.push({ label: `${label}:too-many-redirects` });
    return null;
  } catch (error) {
    debug.steps.push({
      label: `${label}:error`,
      data: error instanceof Error ? error.message : String(error),
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractScriptResult(value: unknown): string | null {
  if (typeof value === 'string') {
    const cleaned = cleanVideoUrl(value);
    if (!/^https?:\/\//i.test(cleaned)) return null;
    if (isLikelyVideoUrl(cleaned) || scoreVideoUrl(cleaned) >= 0) return cleaned;
    return cleaned;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['url', 'videoUrl', 'src', 'result']) {
      const found = extractScriptResult(record[key]);
      if (found) return found;
    }
  }
  return null;
}

function shouldLoadNested(url: string, matchVideo: MatchVideoConfig): boolean {
  if (matchVideo.enableNestedUrl === false) return false;
  if (!matchVideo.matchNestedUrl) return false;
  const regex = compileRegex(matchVideo.matchNestedUrl, 'i');
  return !!regex && regex.test(url);
}

/**
 * 从 HTML 中解析视频地址：
 * 1. 配置正则匹配（含逐 URL 匹配，兼容 ^...$）
 * 2. iframe / <video>/<source> 标签
 * 3. 匹配 matchNestedUrl 的嵌套播放页
 */
async function resolveFromHtml(
  html: string,
  baseUrl: string,
  matchVideo: MatchVideoConfig,
  userAgent: string | undefined,
  debug: ExtractDebugInfo,
  depth: number,
): Promise<string | null> {
  if (matchVideo.matchVideoUrl) {
    const matched = findVideoUrlInHtml(html, matchVideo.matchVideoUrl);
    if (matched) return matched;
  }

  // macCMS 播放页：encrypt=1/2 可直接在本地解码
  const macCmsUrl = extractMacCmsVideoUrl(html);
  if (macCmsUrl) {
    const matched = matchVideo.matchVideoUrl
      ? matchUrlByPattern(macCmsUrl, matchVideo.matchVideoUrl)
      : null;
    if (matched) return matched;
    if (isLikelyVideoUrl(macCmsUrl)) return macCmsUrl;
    // 解码结果可能是另一个播放页（例如镜像站跳转），继续向下解析一层
    if (depth < 2 && isSafeHttpUrl(macCmsUrl)) {
      debug.steps.push({ label: 'maccms:nested', data: macCmsUrl });
      const page = await fetchPage(macCmsUrl, matchVideo, userAgent, 12000, debug, 'maccms');
      if (page) {
        const found = await resolveFromHtml(
          page.html,
          page.finalUrl,
          matchVideo,
          userAgent,
          debug,
          depth + 1,
        );
        if (found) return found;
      }
    }
  }

  const iframes = extractIframeUrls(html, baseUrl);
  for (const iframe of iframes) {
    if (matchVideo.matchVideoUrl) {
      const matched = matchUrlByPattern(iframe, matchVideo.matchVideoUrl);
      if (matched) return matched;
    }
    if (isLikelyVideoUrl(iframe)) return cleanVideoUrl(iframe);
  }

  const mediaUrls = extractMediaTagUrls(html, baseUrl);
  if (mediaUrls.length > 0) {
    if (matchVideo.matchVideoUrl) {
      for (const url of mediaUrls) {
        const matched = matchUrlByPattern(url, matchVideo.matchVideoUrl);
        if (matched) return matched;
      }
    }
    const best = chooseBestVideoUrl(mediaUrls);
    if (best) return best;
  }

  if (depth >= 2) return null;

  const nestedCandidates: string[] = [];
  for (const iframe of iframes) {
    if (shouldLoadNested(iframe, matchVideo)) nestedCandidates.push(iframe);
  }
  for (const url of extractHttpUrlsFromText(html).slice(0, 500)) {
    if (matchVideo.matchVideoUrl) {
      const matched = matchUrlByPattern(url, matchVideo.matchVideoUrl);
      if (matched) return matched;
    }
    if (shouldLoadNested(url, matchVideo)) nestedCandidates.push(url);
  }

  const unique = Array.from(new Set(nestedCandidates)).slice(0, 3);
  for (const nestedUrl of unique) {
    if (!isSafeHttpUrl(nestedUrl)) continue;
    debug.steps.push({ label: 'nested:fetch', data: nestedUrl });
    const page = await fetchPage(nestedUrl, matchVideo, userAgent, 12000, debug, 'nested');
    if (!page) continue;
    if (matchVideo.matchVideoUrl) {
      const matched = matchUrlByPattern(page.finalUrl, matchVideo.matchVideoUrl);
      if (matched) return matched;
    }
    const found = await resolveFromHtml(
      page.html,
      page.finalUrl,
      matchVideo,
      userAgent,
      debug,
      depth + 1,
    );
    if (found) return found;
  }
  return null;
}

/** 解析视频地址：先尝试轻量直连（节省 Browserless 额度），再使用 Browserless 渲染。 */
export async function extractVideoUrl(request: ExtractRequest): Promise<ExtractResult> {
  const { episodeUrl, matchVideo, browserlessKey } = request;
  const debug: ExtractDebugInfo = { steps: [] };
  const userAgent =
    request.userAgent?.trim() || matchVideo.addHeadersToVideo?.userAgent?.trim() || undefined;

  // 剧集地址本身可能就是播放器地址（带 url=... 参数）
  if (matchVideo.matchVideoUrl) {
    const directMatch = matchUrlByPattern(episodeUrl, matchVideo.matchVideoUrl);
    if (directMatch) {
      debug.steps.push({ label: 'episodeUrl:matched' });
      return { videoUrl: directMatch, debug };
    }
  }

  const forceBrowser = matchVideo.useBrowserRender === true || matchVideo.forceBrowserFirst === true;
  if (!forceBrowser) {
    debug.steps.push({ label: 'direct:start' });
    const page = await fetchPage(
      episodeUrl,
      matchVideo,
      userAgent,
      Math.min(matchVideo.timeout ?? 8000, 8000),
      debug,
      'direct',
    );
    if (page) {
      if (matchVideo.matchVideoUrl) {
        const finalMatch = matchUrlByPattern(page.finalUrl, matchVideo.matchVideoUrl);
        if (finalMatch) return { videoUrl: finalMatch, debug };
      }
      const found = await resolveFromHtml(
        page.html,
        page.finalUrl,
        matchVideo,
        userAgent,
        debug,
        0,
      );
      if (found) {
        debug.steps.push({ label: 'direct:found' });
        return { videoUrl: found, debug };
      }
    }
  }

  debug.steps.push({ label: 'browser:start' });
  const captureSource = matchVideo.captureNetworkPattern || matchVideo.matchVideoUrl;
  const sanitizedCapture = captureSource ? sanitizeRegexPattern(captureSource, 'i') : null;

  const result = await smartBrowserExtract(episodeUrl, {
    waitFor: matchVideo.waitForSelector,
    waitMs: matchVideo.waitMs ?? 3000,
    timeout: Math.min(matchVideo.timeout ?? 30000, 35000),
    capturePattern: sanitizedCapture?.source,
    captureFlags: sanitizedCapture?.flags,
    script: matchVideo.extractFunction,
    cookies: matchVideo.cookies,
    userAgent,
    browserlessKey,
  });

  debug.steps.push({
    label: 'browser:result',
    data: {
      htmlLength: result.html.length,
      capturedCount: result.capturedUrls.length,
      hasScriptResult: result.scriptResult != null,
      finalUrl: result.finalUrl,
    },
  });

  const scriptUrl = extractScriptResult(result.scriptResult);
  if (scriptUrl) return { videoUrl: scriptUrl, debug };

  if (matchVideo.matchVideoUrl) {
    const finalMatch = matchUrlByPattern(result.finalUrl, matchVideo.matchVideoUrl);
    if (finalMatch) return { videoUrl: finalMatch, debug };
  }

  // 先按配置正则检查捕获到的请求 URL
  if (matchVideo.matchVideoUrl) {
    const matchedCaptured: string[] = [];
    for (const captured of result.capturedUrls) {
      const matched = matchUrlByPattern(captured, matchVideo.matchVideoUrl);
      if (matched) matchedCaptured.push(matched);
    }
    const best = chooseBestVideoUrl(matchedCaptured);
    if (best) return { videoUrl: best, debug };
    if (matchedCaptured.length > 0) return { videoUrl: matchedCaptured[0], debug };
  }

  const capturedBest = chooseBestVideoUrl(result.capturedUrls);
  if (capturedBest) return { videoUrl: capturedBest, debug };

  if (matchVideo.matchVideoUrl) {
    const fromHtml = findVideoUrlInHtml(result.html, matchVideo.matchVideoUrl);
    if (fromHtml) return { videoUrl: fromHtml, debug };
  }

  const fromHtml = await resolveFromHtml(
    result.html,
    result.finalUrl || episodeUrl,
    matchVideo,
    userAgent,
    debug,
    0,
  );
  if (fromHtml) return { videoUrl: fromHtml, debug };

  // 自定义捕获规则命中但没有常见后缀时，信任第一个 http 地址
  if (matchVideo.captureNetworkPattern) {
    const first = result.capturedUrls
      .map(cleanVideoUrl)
      .find((u) => /^https?:\/\//i.test(u) && !u.toLowerCase().includes('.ts'));
    if (first) return { videoUrl: first, debug };
  }

  return { videoUrl: null, debug };
}
