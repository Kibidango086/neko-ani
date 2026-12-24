interface WtFile {
  name: string;
  length: number;
  streamTo(elem: HTMLVideoElement): HTMLVideoElement;
}

interface WtTorrent {
  name: string;
  infoHash: string;
  files: WtFile[];
  numPeers: number;
  downloaded: number;
  length: number;
  downloadSpeed: number;
  progress: number;
  on(event: string, cb: (...args: unknown[]) => void): void;
}

interface WtClient {
  add(id: string, opts: Record<string, unknown>, cb?: (torrent: WtTorrent) => void): WtTorrent;
  createServer(opts: { controller: ServiceWorkerRegistration }, force?: 'browser' | 'node'): unknown;
  destroy(cb?: () => void): void;
  on(event: string, cb: (...args: unknown[]) => void): void;
}

type WtConstructor = new (opts?: Record<string, unknown>) => WtClient;

declare global {
  interface Window {
    WebTorrent?: WtConstructor;
  }
}

let loadPromise: Promise<WtConstructor> | null = null;

export function loadWebTorrent(): Promise<WtConstructor> {
  if (typeof window === 'undefined') return Promise.reject(new Error('仅支持浏览器环境'));
  if (window.WebTorrent) return Promise.resolve(window.WebTorrent);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<WtConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.textContent = `import WebTorrent from '/vendor/webtorrent.min.js'; window.WebTorrent = WebTorrent; window.dispatchEvent(new Event('neko-wt-ready'));`;

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('neko-wt-ready', onReady);
      clearTimeout(timer);
    };
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      loadPromise = null;
      reject(new Error(message));
    };
    const onReady = () => {
      if (settled || !window.WebTorrent) return;
      settled = true;
      cleanup();
      resolve(window.WebTorrent);
    };

    const timer = setTimeout(() => fail('加载 WebTorrent 模块超时'), 12_000);
    window.addEventListener('neko-wt-ready', onReady);
    script.onerror = () => fail('加载 WebTorrent 模块失败');
    document.head.appendChild(script);
  });
  return loadPromise;
}

const VIDEO_EXT = /\.(mp4|m4v|webm|mkv|mov|avi|ts)$/i;
const PREFERRED_EXT = /\.(mp4|m4v|webm)$/i;

function pickFile(files: WtFile[]): WtFile | undefined {
  const videos = files.filter((file) => VIDEO_EXT.test(file.name));
  const pool = videos.length > 0 ? videos : files;
  const preferred = pool.filter((file) => PREFERRED_EXT.test(file.name));
  const candidates = preferred.length > 0 ? preferred : pool;
  return [...candidates].sort((a, b) => b.length - a.length)[0];
}

export interface BtStreamStats {
  peers: number;
  downloadSpeed: number;
  progress: number;
  downloaded: number;
  length: number;
}

export interface BtStreamHandlers {
  onStatus?: (status: string) => void;
  onFile?: (name: string) => void;
  onStats?: (stats: BtStreamStats) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

export interface BtStreamHandle {
  destroy: () => void;
}

export async function startBtStream(
  magnet: string,
  video: HTMLVideoElement,
  handlers: BtStreamHandlers,
): Promise<BtStreamHandle> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('当前浏览器不支持 Service Worker，无法边下边看');
  }
  if (!window.isSecureContext) {
    throw new Error('边下边看需要 HTTPS 或 localhost 环境');
  }

  handlers.onStatus?.('加载 WebTorrent...');
  const WebTorrent = await loadWebTorrent();

  handlers.onStatus?.('注册流媒体 Service Worker...');
  const registration = await navigator.serviceWorker.register('/sw.min.js', { scope: '/' });
  await navigator.serviceWorker.ready;

  const client = new WebTorrent();
  let destroyed = false;
  let statsTimer: ReturnType<typeof setInterval> | undefined;
  let metadataTimer: ReturnType<typeof setTimeout> | undefined;
  let torrent: WtTorrent | null = null;

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    if (statsTimer) clearInterval(statsTimer);
    if (metadataTimer) clearTimeout(metadataTimer);
    try {
      client.destroy();
    } catch {
      /* ignore */
    }
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* ignore */
    }
  };

  try {
    client.createServer({ controller: registration }, 'browser');
  } catch (error) {
    destroy();
    throw new Error(
      `初始化 WebTorrent 流媒体服务失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }

  client.on('error', (error: unknown) => {
    if (destroyed) return;
    handlers.onError?.(error instanceof Error ? error.message : String(error));
  });

  handlers.onStatus?.('获取种子元数据...');

  metadataTimer = setTimeout(() => {
    if (destroyed || torrent) return;
    handlers.onError?.('获取种子元数据超时：没有找到可用的 WebRTC 节点。BT 边下边看依赖 WebRTC 节点，部分种子可能无法在浏览器中直接播放。');
    destroy();
  }, 30_000);

  client.add(magnet, {}, (readyTorrent) => {
    if (destroyed) return;
    torrent = readyTorrent;
    if (metadataTimer) clearTimeout(metadataTimer);

    const file = pickFile(readyTorrent.files ?? []);
    if (!file) {
      handlers.onError?.('种子中没有可播放的文件');
      destroy();
      return;
    }

    handlers.onFile?.(file.name);
    handlers.onStatus?.('开始边下边看');

    try {
      file.streamTo(video);
      void video.play().catch(() => {
        /* 浏览器可能阻止自动播放，用户手动点击即可 */
      });
    } catch (error) {
      handlers.onError?.(error instanceof Error ? error.message : String(error));
      destroy();
      return;
    }

    statsTimer = setInterval(() => {
      if (destroyed || !torrent) return;
      handlers.onStats?.({
        peers: torrent.numPeers,
        downloadSpeed: torrent.downloadSpeed,
        progress: torrent.progress,
        downloaded: torrent.downloaded,
        length: torrent.length,
      });
      if (torrent.progress >= 1) handlers.onDone?.();
    }, 1000);

    readyTorrent.on('error', (error: unknown) => {
      if (destroyed) return;
      handlers.onError?.(error instanceof Error ? error.message : String(error));
    });
  });

  return { destroy };
}
