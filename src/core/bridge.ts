import type { BridgeFetchOptions, BridgeResponse, NekoBridge } from '@/shared/types';
import { AppError } from '@/shared/errors';

declare global {
  interface Window {
    NEKO_ANI_BRIDGE?: NekoBridge;
  }
}

export function getBridge(): NekoBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.NEKO_ANI_BRIDGE;
  if (bridge && typeof bridge.fetch === 'function') return bridge;
  return null;
}

/** 等待油猴脚本注入 bridge（若已存在立即返回）。 */
export function waitForBridge(timeoutMs = 2500): Promise<NekoBridge | null> {
  const existing = getBridge();
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (bridge: NekoBridge | null) => {
      if (settled) return;
      settled = true;
      if (interval) clearInterval(interval);
      if (timer) clearTimeout(timer);
      window.removeEventListener('neko-ani-bridge-ready', onReady);
      resolve(bridge);
    };

    const onReady = () => {
      const bridge = getBridge();
      if (bridge) finish(bridge);
    };

    window.addEventListener('neko-ani-bridge-ready', onReady);
    interval = setInterval(() => {
      const bridge = getBridge();
      if (bridge) finish(bridge);
    }, 150);
    timer = setTimeout(() => finish(getBridge()), timeoutMs);
  });
}

const FORBIDDEN_DIRECT_HEADERS = new Set([
  'referer',
  'origin',
  'cookie',
  'user-agent',
  'host',
  'content-length',
]);

async function directRequest(url: string, options: BridgeFetchOptions): Promise<BridgeResponse> {
  const controller = new AbortController();
  const timeout = options.timeout ?? 30000;
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(options.headers ?? {})) {
    if (!FORBIDDEN_DIRECT_HEADERS.has(key.toLowerCase())) headers[key] = value;
  }

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body,
      signal: controller.signal,
      credentials: 'omit',
    });
    const responseType = options.responseType ?? 'text';
    const data =
      responseType === 'arraybuffer' ? await response.arrayBuffer() : await response.text();
    const responseHeaders = Array.from(response.headers.entries())
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
    return {
      status: response.status,
      data,
      headers: responseHeaders,
      finalUrl: response.url || url,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 通用 HTTP 请求：优先走油猴 bridge 绕过 CORS；没有 bridge 时退化为普通 fetch。
 * 不检查 HTTP 状态码（由调用方决定）。
 */
export async function httpRequest(
  url: string,
  options: BridgeFetchOptions = {},
): Promise<BridgeResponse> {
  const bridge = getBridge() ?? (await waitForBridge(1200));
  if (bridge) {
    return bridge.fetch(url, {
      method: options.method ?? 'GET',
      headers: options.headers,
      body: options.body,
      responseType: options.responseType ?? 'text',
      timeout: options.timeout ?? 30000,
    });
  }
  return directRequest(url, options);
}

/** 必须通过油猴 bridge 的请求（用于抓取会被 CORS 拦截的片源站点）。 */
export async function requireBridgeRequest(
  url: string,
  options: BridgeFetchOptions = {},
): Promise<BridgeResponse> {
  const bridge = getBridge() ?? (await waitForBridge(2500));
  if (!bridge) {
    throw new AppError(
      'userscript_required',
      '未检测到 Neko-Ani 油猴脚本，请先安装并刷新页面后再搜索片源',
    );
  }
  const response = await bridge.fetch(url, {
    method: options.method ?? 'GET',
    headers: options.headers,
    body: options.body,
    responseType: options.responseType ?? 'text',
    timeout: options.timeout ?? 30000,
  });
  if (response.status >= 400) {
    throw new AppError('http', `请求失败（HTTP ${response.status}）`, response.status);
  }
  return response;
}

export function responseToText(response: BridgeResponse): string {
  if (typeof response.data === 'string') return response.data;
  return new TextDecoder('utf-8').decode(response.data);
}

export function responseToBuffer(response: BridgeResponse): ArrayBuffer {
  if (response.data instanceof ArrayBuffer) return response.data;
  return new TextEncoder().encode(response.data).buffer as ArrayBuffer;
}

export async function requireBridgeText(
  url: string,
  options: BridgeFetchOptions = {},
): Promise<{ text: string; finalUrl: string; status: number }> {
  const response = await requireBridgeRequest(url, { ...options, responseType: 'text' });
  return { text: responseToText(response), finalUrl: response.finalUrl, status: response.status };
}
