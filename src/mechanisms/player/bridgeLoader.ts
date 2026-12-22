import type {
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from 'hls.js';
import { httpRequest, responseToBuffer } from '@/core/bridge';

function createStats(): LoaderStats {
  return {
    aborted: false,
    loaded: 0,
    retry: 0,
    total: 0,
    chunkCount: 0,
    bwEstimate: 0,
    loading: { start: 0, first: 0, end: 0 },
    parsing: { start: 0, end: 0 },
    buffering: { start: 0, first: 0, end: 0 },
  };
}

/**
 * hls.js Loader：通过油猴 bridge 拉取 m3u8 / 分片，绕过 CORS 与 Referer / Cookie / UA 限制。
 */
export function createBridgeLoader(
  headers: Record<string, string> = {},
): new () => Loader<LoaderContext> {
  return class BridgeLoader implements Loader<LoaderContext> {
    context: LoaderContext | null = null;
    stats: LoaderStats = createStats();
    private aborted = false;

    load(
      context: LoaderContext,
      _config: LoaderConfiguration,
      callbacks: LoaderCallbacks<LoaderContext>,
    ): void {
      this.context = context;
      this.aborted = false;
      this.stats = createStats();
      this.stats.loading.start = performance.now();

      const responseType = context.responseType === 'arraybuffer' ? 'arraybuffer' : 'text';

      httpRequest(context.url, {
        method: 'GET',
        headers: { ...headers },
        responseType,
        timeout: 30_000,
      })
        .then((response) => {
          if (this.aborted) return;
          if (response.status >= 400) {
            throw new Error(`HTTP ${response.status}`);
          }

          const now = performance.now();
          this.stats.loading.first = now;
          this.stats.loading.end = now;
          this.stats.parsing.start = now;
          this.stats.parsing.end = now;
          this.stats.buffering.start = now;
          this.stats.buffering.first = now;
          this.stats.buffering.end = now;

          let data: string | ArrayBuffer;
          if (responseType === 'arraybuffer') {
            data = responseToBuffer(response);
          } else {
            data =
              typeof response.data === 'string'
                ? response.data
                : new TextDecoder('utf-8').decode(response.data);
          }

          this.stats.loaded = typeof data === 'string' ? data.length : data.byteLength;
          this.stats.total = this.stats.loaded;
          this.stats.chunkCount = 1;

          callbacks.onSuccess(
            { url: response.finalUrl || context.url, data, code: response.status },
            this.stats,
            context,
            null,
          );
        })
        .catch((error: unknown) => {
          if (this.aborted) return;
          const message = error instanceof Error ? error.message : String(error);
          callbacks.onError({ code: 0, text: message }, context, null, this.stats);
        });
    }

    abort(): void {
      this.aborted = true;
      this.stats.aborted = true;
    }

    destroy(): void {
      this.aborted = true;
      this.context = null;
    }

    getCacheAge(): number | null {
      return null;
    }

    getResponseHeader(): string | null {
      return null;
    }
  };
}
