import type { BridgeFetchOptions, BridgeResponse, NekoBridge } from '../shared/types';
import { USERSCRIPT_VERSION } from '../shared/version';

declare const unsafeWindow: (Window & typeof globalThis) | undefined;

interface GMResponse {
  status: number;
  response?: string | ArrayBuffer;
  responseText?: string;
  responseHeaders?: string;
  finalUrl?: string;
}

interface GMDetails {
  method: string;
  url: string;
  headers?: Record<string, string>;
  data?: string;
  responseType?: 'text' | 'arraybuffer';
  timeout?: number;
  onload?: (response: GMResponse) => void;
  onerror?: (error: unknown) => void;
  ontimeout?: () => void;
  onabort?: () => void;
}

declare function GM_xmlhttpRequest(details: GMDetails): void;

const VERSION = USERSCRIPT_VERSION;
const MIN_TIMEOUT = 5_000;
const MAX_TIMEOUT = 120_000;

function buildHeaders(url: string, options: BridgeFetchOptions): Record<string, string> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };

  if (headers['X-Neko-Referer']) {
    headers.Referer = headers['X-Neko-Referer'];
    delete headers['X-Neko-Referer'];
  }
  if (!headers.Referer) {
    try {
      headers.Referer = new URL(url).origin + '/';
    } catch {
      /* ignore */
    }
  }
  return headers;
}

function bridgeFetch(url: string, options: BridgeFetchOptions = {}): Promise<BridgeResponse> {
  return new Promise((resolve, reject) => {
    if (!/^https?:\/\//i.test(url)) {
      reject(new Error('仅支持 http(s) 地址'));
      return;
    }

    const responseType = options.responseType === 'arraybuffer' ? 'arraybuffer' : 'text';
    const timeout = Math.min(MAX_TIMEOUT, Math.max(MIN_TIMEOUT, options.timeout ?? 30_000));

    GM_xmlhttpRequest({
      method: options.method ?? 'GET',
      url,
      headers: buildHeaders(url, options),
      data: options.body,
      responseType,
      timeout,
      onload: (response) => {
        let data: string | ArrayBuffer;
        if (responseType === 'arraybuffer') {
          data = response.response instanceof ArrayBuffer ? response.response : new ArrayBuffer(0);
        } else {
          data = typeof response.response === 'string' ? response.response : response.responseText ?? '';
        }
        resolve({
          status: response.status,
          data,
          headers: response.responseHeaders ?? '',
          finalUrl: response.finalUrl || url,
        });
      },
      onerror: () => reject(new Error('网络请求失败')),
      ontimeout: () => reject(new Error('请求超时')),
      onabort: () => reject(new Error('请求已取消')),
    });
  });
}

const bridge: NekoBridge = {
  version: VERSION,
  fetch: bridgeFetch,
};

function exposeBridge(): void {
  const target = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window) as Window & {
    NEKO_ANI_BRIDGE?: NekoBridge;
    NEKO_ANI_BRIDGE_VERSION?: string;
  };

  target.NEKO_ANI_BRIDGE = bridge;
  target.NEKO_ANI_BRIDGE_VERSION = VERSION;
  try {
    window.NEKO_ANI_BRIDGE = bridge;
  } catch {
    /* sandbox 环境可能不允许写 window */
  }

  try {
    target.dispatchEvent(
      new CustomEvent('neko-ani-bridge-ready', { detail: { version: VERSION } }),
    );
  } catch {
    /* ignore */
  }

  console.log(`%c🐾 [Neko-Helper] Bridge v${VERSION} ready`, 'color:#d0bcff;font-weight:bold;');
}

exposeBridge();
