import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type Hls from 'hls.js';
import { getBridge, httpRequest, responseToBuffer, waitForBridge } from '@/core/bridge';
import { detectStreamType } from '@/shared/video';
import type { PlaybackHeaders } from '@/data/sources/service';
import { createBridgeLoader } from './bridgeLoader';

interface VideoPlayerProps {
  src: string;
  /** 片源配置推导出的播放请求头（Referer / User-Agent / Cookie 等） */
  headers?: PlaybackHeaders;
  autoPlay?: boolean;
}

function buildHeaders(headers?: PlaybackHeaders): Record<string, string> {
  const result: Record<string, string> = {};
  if (headers?.referer) result.Referer = headers.referer;
  if (headers?.userAgent) result['User-Agent'] = headers.userAgent;
  if (headers?.cookie) result.Cookie = headers.cookie;
  if (headers?.extra) Object.assign(result, headers.extra);
  return result;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ src, headers, autoPlay = true }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [blobLoading, setBlobLoading] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const headersKey = JSON.stringify(headers ?? {});

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    const requestHeaders = buildHeaders(headers);
    const streamType = detectStreamType(src);
    let cancelled = false;
    let hls: Hls | null = null;
    let blobUrl: string | null = null;
    let blobTried = false;
    let networkRetries = 0;
    let mediaRecovered = false;

    setPlayerError(null);
    setReady(false);
    setBlobLoading(false);

    const fail = (message: string) => {
      if (cancelled) return;
      setPlayerError(message);
    };

    const startPlayback = () => {
      if (!autoPlay) return;
      void video.play().catch(() => {
        /* 浏览器可能阻止自动播放，用户手动点击即可 */
      });
    };

    /** 原生 <video> 无法设置 Referer/Cookie/UA，失败后尝试通过油猴完整拉取再播放 */
    const loadNativeViaBridge = async () => {
      const bridge = getBridge();
      if (!bridge) {
        fail('视频加载失败，请尝试其他剧集或片源');
        return;
      }
      setBlobLoading(true);
      try {
        const response = await httpRequest(src, {
          method: 'GET',
          headers: requestHeaders,
          responseType: 'arraybuffer',
          timeout: 120_000,
        });
        if (cancelled) return;
        if (response.status >= 400) throw new Error(`HTTP ${response.status}`);
        const buffer = responseToBuffer(response);
        blobUrl = URL.createObjectURL(new Blob([buffer], { type: 'video/mp4' }));
        video.src = blobUrl;
        startPlayback();
      } catch (error) {
        if (!cancelled) {
          fail(
            `视频加载失败：${error instanceof Error ? error.message : '请尝试其他剧集或片源'}`,
          );
        }
      } finally {
        if (!cancelled) setBlobLoading(false);
      }
    };

    const setup = async () => {
      if (streamType === 'native') {
        video.src = src;
        startPlayback();
        return;
      }

      const mod = await import('hls.js');
      if (cancelled) return;
      const HlsCtor = mod.default;

      if (HlsCtor.isSupported()) {
        const bridge = getBridge() ?? (await waitForBridge(1200));
        if (cancelled) return;

        const config: Partial<import('hls.js').HlsConfig> = {
          enableWorker: true,
          backBufferLength: 30,
          maxBufferLength: 30,
        };

        if (bridge) {
          const BridgeLoader = createBridgeLoader(requestHeaders);
          config.loader = BridgeLoader as unknown as import('hls.js').HlsConfig['loader'];
          config.pLoader = BridgeLoader as unknown as import('hls.js').HlsConfig['pLoader'];
          config.fLoader = BridgeLoader as unknown as import('hls.js').HlsConfig['fLoader'];
        }

        hls = new HlsCtor(config);

        hls.on(HlsCtor.Events.MANIFEST_PARSED, startPlayback);
        hls.on(HlsCtor.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;

          if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
            networkRetries++;
            try {
              hls?.startLoad();
              return;
            } catch {
              /* fallthrough */
            }
          }
          if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !mediaRecovered) {
            mediaRecovered = true;
            try {
              hls?.recoverMediaError();
              return;
            } catch {
              /* fallthrough */
            }
          }

          fail(`播放失败：${data.details || data.type}`);
          hls?.destroy();
          hls = null;
        });

        hls.loadSource(src);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src;
        startPlayback();
      } else {
        fail('当前浏览器不支持 HLS 播放');
      }
    };

    void setup();

    const onCanPlay = () => setReady(true);
    const onVideoError = () => {
      if (streamType === 'native') {
        if (!blobTried && getBridge()) {
          blobTried = true;
          void loadNativeViaBridge();
          return;
        }
        fail('视频加载失败，请尝试其他剧集或片源');
      }
    };

    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('error', onVideoError);

    return () => {
      cancelled = true;
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('error', onVideoError);
      if (hls) {
        hls.destroy();
        hls = null;
      }
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      video.removeAttribute('src');
      video.load();
    };
  }, [src, headersKey, autoPlay, retryNonce]);

  return (
    <div className="relative h-full w-full bg-black">
      <video
        ref={videoRef}
        controls
        playsInline
        preload="metadata"
        className="h-full w-full bg-black"
      />

      {(blobLoading || (!ready && !playerError)) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45">
          <Spinner className="size-7 text-white" />
          {blobLoading && (
            <p className="text-xs text-white">正在通过油猴脚本加载视频...</p>
          )}
        </div>
      )}

      {playerError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-card p-6 text-center">
          <div className="max-w-sm space-y-3">
            <AlertTriangle className="mx-auto size-6 text-destructive" aria-hidden />
            <p className="text-sm text-muted-foreground">{playerError}</p>
            <Button size="sm" onClick={() => setRetryNonce((n) => n + 1)}>
              <RotateCcw aria-hidden />
              重新加载
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
