import { AppError } from '../../src/shared/errors.js';

const DEFAULT_HOST = 'chrome.browserless.io';
const TOKEN_PATTERN = /^[A-Za-z0-9._~-]{6,200}$/;

export interface BrowserExtractOptions {
  waitFor?: string;
  waitMs?: number;
  timeout?: number;
  capturePattern?: string;
  captureFlags?: string;
  script?: string;
  cookies?: string;
  userAgent?: string;
  browserlessKey?: string;
}

export interface BrowserExtractResult {
  html: string;
  capturedUrls: string[];
  scriptResult: unknown;
  finalUrl: string;
}

function allowedHosts(): Set<string> {
  const raw = process.env.BROWSERLESS_ALLOWED_HOSTS?.trim();
  const hosts = (raw ? raw.split(',') : [DEFAULT_HOST])
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return new Set(hosts.length > 0 ? hosts : [DEFAULT_HOST]);
}

/**
 * 生成 Browserless 接口地址。
 * 支持：纯 API Key（走官方 chrome.browserless.io）或白名单内的完整 URL。
 */
export function buildBrowserlessEndpoint(
  keyOrUrl: string | undefined,
  path: '/function' | '/content',
  timeoutMs: number,
): string {
  const fromEnv = process.env.BROWSERLESS_URL?.trim() || '';
  const raw = (keyOrUrl || fromEnv).trim();
  if (!raw) {
    throw new AppError(
      'validation',
      '未配置 Browserless：请在设置中添加 API Key，或在服务端设置 BROWSERLESS_URL',
    );
  }

  const isUrl = raw.includes('://');
  if (!isUrl) {
    if (!TOKEN_PATTERN.test(raw)) {
      throw new AppError('validation', 'Browserless API Key 格式无效');
    }
    const url = new URL(`https://${DEFAULT_HOST}${path}`);
    url.searchParams.set('token', raw);
    url.searchParams.set('timeout', String(timeoutMs + 5000));
    return url.toString();
  }

  let parsed: URL;
  try {
    parsed = new URL(raw.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:'));
  } catch {
    throw new AppError('validation', 'Browserless 地址格式无效');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError('validation', 'Browserless 地址仅支持 http(s)');
  }
  // 环境变量由服务端管理员配置，视为可信；用户传入的 URL 必须命中白名单
  const isFromEnv = raw === fromEnv;
  if (!isFromEnv && !allowedHosts().has(parsed.hostname.toLowerCase())) {
    throw new AppError('validation', `不允许的 Browserless 主机：${parsed.hostname}`);
  }
  parsed.pathname = path;
  parsed.searchParams.set('timeout', String(timeoutMs + 5000));
  return parsed.toString();
}

const BROWSER_FUNCTION_CODE = `
export default async ({ page, context }) => {
  const { url, waitFor, waitMs, timeout, capturePattern, captureFlags, script, cookies, userAgent } = context;
  const capturedUrls = [];
  const videoPattern = /\\.(m3u8|mp4|m4v|flv|webm|mkv)(\\?|#|&|$)/i;
  let customMatcher = null;
  if (capturePattern) {
    try { customMatcher = new RegExp(capturePattern, captureFlags || 'i'); } catch (e) { customMatcher = null; }
  }
  const isCandidate = (u) => {
    if (!/^https?:\\/\\//i.test(u)) return false;
    if (videoPattern.test(u)) return true;
    if (customMatcher && customMatcher.test(u)) return true;
    return false;
  };

  await page.setUserAgent(userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36');
  if (cookies) {
    try { await page.setExtraHTTPHeaders({ Cookie: cookies }); } catch (e) {}
  }

  await page.setRequestInterception(true);
  page.on('request', (request) => {
    try {
      const u = request.url();
      if (isCandidate(u) && !capturedUrls.includes(u)) capturedUrls.push(u);
    } catch (e) {}
    request.continue().catch(() => {});
  });

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeout || 30000 });
  } catch (e) {}

  if (waitFor) {
    try { await page.waitForSelector(waitFor, { timeout: Math.min(6000, timeout || 30000) }); } catch (e) {}
  }
  if (waitMs) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  // 有些播放器（或 iframe 播放器）需要点击播放才会发出 m3u8/mp4 请求
  if (capturedUrls.length === 0) {
    const playSelectors = ['video', '.dplayer-play-icon', '.art-control-play', '.vjs-big-play-button', '.play-button', '.player-play'];
    const frames = [];
    try {
      if (page.frames) frames.push(...page.frames());
      if (!frames.includes(page.mainFrame ? page.mainFrame() : page)) frames.push(page);
    } catch (e) {
      frames.push(page);
    }
    outer:
    for (const frame of frames) {
      for (const sel of playSelectors) {
        try {
          const el = await frame.$(sel);
          if (el) {
            await el.click({ timeout: 1000 }).catch(() => {});
            await new Promise((resolve) => setTimeout(resolve, 1800));
            if (capturedUrls.length > 0) break outer;
          }
        } catch (e) {}
      }
    }
    if (capturedUrls.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }

  let scriptResult = null;
  if (script) {
    try {
      scriptResult = await page.evaluate((source) => {
        try {
          const fn = (0, eval)('(' + source + ')');
          if (typeof fn === 'function') return fn();
        } catch (e) {}
        try {
          return (0, eval)('(function() { ' + source + ' })()');
        } catch (e) {
          return null;
        }
      }, script);
    } catch (e) {}
  }

  const html = await page.content();
  let finalUrl = url;
  try { finalUrl = page.url() || url; } catch (e) {}
  return { html, capturedUrls, scriptResult, finalUrl };
};
`.trim();

/** 通过 Browserless 执行页面渲染 + 网络请求捕获 + 脚本提取。 */
export async function smartBrowserExtract(
  url: string,
  options: BrowserExtractOptions,
): Promise<BrowserExtractResult> {
  const timeout = options.timeout ?? 30000;
  const endpoint = buildBrowserlessEndpoint(options.browserlessKey, '/function', timeout);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout + 8000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: BROWSER_FUNCTION_CODE,
        context: {
          url,
          waitFor: options.waitFor,
          waitMs: options.waitMs ?? 3000,
          timeout,
          capturePattern: options.capturePattern,
          captureFlags: options.captureFlags,
          script: options.script,
          cookies: options.cookies,
          userAgent: options.userAgent,
        },
      }),
      signal: controller.signal,
    });

    const raw = await response.text();
    if (!response.ok) {
      throw new AppError('http', `Browserless 请求失败（HTTP ${response.status}）`, response.status);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new AppError('http', 'Browserless 返回了无效数据');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new AppError('http', 'Browserless 返回了无效数据');
    }
    const result = parsed as Record<string, unknown>;
    if (typeof result.message === 'string' && !('html' in result)) {
      throw new AppError('http', `Browserless 错误：${result.message}`);
    }

    return {
      html: typeof result.html === 'string' ? result.html : '',
      capturedUrls: Array.isArray(result.capturedUrls)
        ? result.capturedUrls.filter((u): u is string => typeof u === 'string')
        : [],
      scriptResult: result.scriptResult ?? null,
      finalUrl: typeof result.finalUrl === 'string' ? result.finalUrl : url,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('timeout', 'Browserless 渲染超时');
    }
    throw new AppError('network', '无法连接 Browserless 服务');
  } finally {
    clearTimeout(timer);
  }
}
