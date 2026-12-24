import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ExternalLink,
  FlaskConical,
  Play,
  RefreshCw,
  Search as SearchIcon,
} from 'lucide-react';
import { searchBt, type BtSearchItem, type BtSourceFilter } from '@/data/bt/service';
import {
  startBtStream,
  type BtFileInfo,
  type BtStreamHandle,
  type BtStreamStats,
} from '@/mechanisms/bt/webtorrent';
import { EmptyState, ErrorState } from '@/components/States';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PlayerIsland } from '@/components/ui/player-island';
import { Progress } from '@/components/ui/progress';
import { RollingNumber } from '@/components/ui/rolling-number';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { TextAnimate } from '@/components/ui/text-animate';
import { Timer } from '@/components/ui/timer';
import { listItemVariants, listVariants } from '@/lib/motion';
import { cn } from '@/lib/utils';

const SOURCE_FILTERS: Array<{ value: BtSourceFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'mikan', label: '蜜柑计划' },
  { value: 'dmhy', label: '动漫花园' },
];

function sourceLabel(source: BtSearchItem['source']): string {
  return source === 'mikan' ? '蜜柑计划' : '动漫花园';
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '大小未知';
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function formatSpeed(bytesPerSecond: number): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return '0 KB/s';
  if (bytesPerSecond < 1024 ** 2) return `${(bytesPerSecond / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSecond / 1024 ** 2).toFixed(1)} MB/s`;
}

function formatDate(value: string | undefined): string {
  if (!value) return '';
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '';
  const date = new Date(time);
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function parseEpisodeInput(value: string): number | undefined {
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 9999 ? parsed : undefined;
}

export const BtPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q')?.trim() ?? '';
  const initialEpisode = parseEpisodeInput(searchParams.get('ep') ?? '');
  const initialSource = (searchParams.get('source') as BtSourceFilter) || 'all';

  const [input, setInput] = useState(initialQuery);
  const [episodeInput, setEpisodeInput] = useState(initialEpisode ? String(initialEpisode) : '');
  const [source, setSource] = useState<BtSourceFilter>(
    SOURCE_FILTERS.some((item) => item.value === initialSource) ? initialSource : 'all',
  );
  const [items, setItems] = useState<BtSearchItem[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedEpisode, setSearchedEpisode] = useState<number | undefined>(initialEpisode);
  const [episodeMatched, setEpisodeMatched] = useState<boolean | null>(null);

  const [activeItem, setActiveItem] = useState<BtSearchItem | null>(null);
  const [streamStatus, setStreamStatus] = useState('');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [stats, setStats] = useState<BtStreamStats | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [videoFiles, setVideoFiles] = useState<BtFileInfo[]>([]);
  const [currentFileIndex, setCurrentFileIndex] = useState<number | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handleRef = useRef<BtStreamHandle | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const runSearch = useCallback(
    async (keyword: string, filter: BtSourceFilter, episode?: number) => {
      const q = keyword.trim();
      if (!q) return;
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setLoading(true);
      setSearched(true);
      setSearchError(null);
      setItems([]);
      setErrors([]);
      setEpisodeMatched(null);
      setSearchedEpisode(episode);
      try {
        const result = await searchBt(q, filter, { episode, signal: controller.signal });
        if (controller.signal.aborted) return;
        setItems(result.items);
        setErrors(result.errors);
        setEpisodeMatched(result.episodeMatched);
      } catch (error) {
        if (controller.signal.aborted) return;
        setSearchError(error instanceof Error ? error.message : 'BT 搜索失败');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (initialQuery) void runSearch(initialQuery, initialSource, initialEpisode);
    return () => searchAbortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 播放器挂载后启动 WebTorrent 流
  useEffect(() => {
    if (!activeItem) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let handle: BtStreamHandle | null = null;
    setStreamStatus('准备中...');
    setStreamError(null);
    setStats(null);
    setFileName(null);
    setStreaming(false);
    setVideoFiles([]);
    setCurrentFileIndex(null);

    startBtStream(
      activeItem.magnet,
      video,
      {
        onStatus: (status) => {
          if (!cancelled) setStreamStatus(status);
        },
        onFile: (name) => {
          if (!cancelled) setFileName(name);
        },
        onFiles: (files) => {
          if (!cancelled) setVideoFiles(files);
        },
        onCurrentFile: (index) => {
          if (!cancelled) setCurrentFileIndex(index);
        },
        onStats: (next) => {
          if (cancelled) return;
          setStats(next);
          setStreaming(true);
        },
        onError: (message) => {
          if (!cancelled) setStreamError(message);
        },
        onDone: () => {
          if (!cancelled) setStreaming(false);
        },
      },
      { preferredEpisode: searchedEpisode },
    )
      .then((streamHandle) => {
        if (cancelled) {
          streamHandle.destroy();
          return;
        }
        handle = streamHandle;
        handleRef.current = streamHandle;
      })
      .catch((error) => {
        if (!cancelled) {
          setStreamError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
      handle?.destroy();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [activeItem, retryNonce, searchedEpisode]);

  useEffect(() => {
    return () => {
      handleRef.current?.destroy();
      handleRef.current = null;
    };
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const keyword = input.trim();
    if (!keyword) return;
    const episode = parseEpisodeInput(episodeInput);
    setSearchParams({
      q: keyword,
      ...(source !== 'all' ? { source } : {}),
      ...(episode ? { ep: String(episode) } : {}),
    });
    void runSearch(keyword, source, episode);
  };

  const playItem = (item: BtSearchItem) => {
    handleRef.current?.destroy();
    handleRef.current = null;
    setStreamError(null);
    setStats(null);
    setStreaming(false);
    setActiveItem(item);
  };

  const stopPlay = () => {
    handleRef.current?.destroy();
    handleRef.current = null;
    setActiveItem(null);
    setStats(null);
    setStreaming(false);
    setStreamError(null);
    setVideoFiles([]);
    setCurrentFileIndex(null);
  };

  const fileOptions = useMemo(
    () =>
      videoFiles.map((file) => ({
        ...file,
        label: `${file.episode ? `第 ${file.episode} 集 · ` : ''}${file.name}`,
      })),
    [videoFiles],
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <TextAnimate
            as="h1"
            text="BT 实验"
            className="text-xl font-semibold tracking-tight md:text-2xl"
          />
          <span className="rounded-md bg-tertiary-container px-1.5 py-0.5 text-[10px] font-medium text-tertiary-container-foreground">
            实验性
          </span>
        </div>
        <p className="mt-1.5 text-sm text-muted-foreground">
          从蜜柑计划与动漫花园搜索 BT 资源，尝试在浏览器中边下边看。
        </p>
        <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          浏览器端 WebTorrent 依赖 WebRTC 节点；MKV / HEVC 编码可能无法在浏览器解码，建议优先尝试 MP4 种子。
        </p>
      </header>

      <form onSubmit={submit} className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-40 flex-1">
            <SearchIcon
              className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="输入番剧名称，例如：芙莉莲"
              aria-label="BT 搜索关键词"
              className="h-10 rounded-full pl-11 pr-4"
            />
          </div>
          <Input
            value={episodeInput}
            onChange={(event) => setEpisodeInput(event.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            placeholder="集数"
            inputMode="numeric"
            aria-label="集数（可选）"
            className="h-10 w-20 rounded-full px-3 text-center"
          />
          <Button type="submit" disabled={loading} className="h-10 rounded-full px-5">
            {loading ? <Spinner className="size-4" /> : <SearchIcon aria-hidden />}
            搜索
          </Button>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {SOURCE_FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={source === item.value}
              onClick={() => setSource(item.value)}
              className={cn(
                'shrink-0 rounded-lg border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                source === item.value
                  ? 'border-transparent bg-secondary text-secondary-foreground'
                  : 'border-outline-variant text-foreground hover:bg-surface-container-high',
              )}
            >
              {item.label}
            </button>
          ))}
          {searched && !loading && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto shrink-0"
              onClick={() => void runSearch(input || initialQuery, source, parseEpisodeInput(episodeInput))}
            >
              <RefreshCw aria-hidden />
              刷新
            </Button>
          )}
        </div>
      </form>

      {/* 播放器 */}
      <AnimatePresence initial={false}>
        {activeItem && (
          <motion.section
            key="bt-player"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden rounded-xl border border-outline-variant bg-black"
          >
            <div className="relative aspect-video w-full bg-black">
              <video ref={videoRef} controls playsInline className="size-full bg-black" />

              <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center">
                <div className="pointer-events-auto">
                  <PlayerIsland
                    id="bt-island"
                    compactLabel="BT 边下边看"
                    title={activeItem.title}
                    meta={
                      stats
                        ? `${stats.peers} 节点 · ${formatSpeed(stats.downloadSpeed)}`
                        : streamStatus
                    }
                  />
                </div>
              </div>

              {streamError && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-container p-6">
                  <div className="max-w-md space-y-3 text-center">
                    <AlertTriangle className="mx-auto size-6 text-destructive" aria-hidden />
                    <p className="text-sm text-muted-foreground">{streamError}</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button size="sm" onClick={() => setRetryNonce((n) => n + 1)}>
                        <RefreshCw aria-hidden />
                        重试
                      </Button>
                      <CopyButton value={activeItem.magnet} />
                      {activeItem.pageUrl && (
                        <Button asChild size="sm" variant="outline">
                          <a href={activeItem.pageUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink aria-hidden />
                            打开页面
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-outline-variant bg-surface-container-low p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-medium">{fileName || activeItem.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {sourceLabel(activeItem.source)} · {formatBytes(activeItem.sizeBytes)}
                    {searchedEpisode ? ` · 第 ${searchedEpisode} 集` : ''}
                    {streamStatus ? ` · ${streamStatus}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Timer running={streaming} resetKey={activeItem.id} />
                  <CopyButton value={activeItem.magnet} />
                  <Button size="sm" variant="outline" onClick={stopPlay}>
                    停止
                  </Button>
                </div>
              </div>

              {fileOptions.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Label className="text-xs text-muted-foreground">选择文件</Label>
                  <Select
                    value={currentFileIndex != null ? String(currentFileIndex) : undefined}
                    onValueChange={(value) => {
                      const index = Number(value);
                      if (!Number.isInteger(index)) return;
                      handleRef.current?.setFile(index);
                    }}
                  >
                    <SelectTrigger className="h-8 w-full max-w-md text-xs" aria-label="选择要播放的文件">
                      <SelectValue placeholder="选择集数文件" />
                    </SelectTrigger>
                    <SelectContent>
                      {fileOptions.map((file) => (
                        <SelectItem key={file.index} value={String(file.index)}>
                          {file.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Progress
                value={Math.round((stats?.progress ?? 0) * 100)}
                aria-label="BT 下载进度"
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  进度{' '}
                  <RollingNumber
                    value={Math.round((stats?.progress ?? 0) * 100)}
                    format={(n) => `${n}%`}
                    className="text-foreground"
                  />
                </span>
                <span>
                  节点 <RollingNumber value={stats?.peers ?? 0} className="text-foreground" />
                </span>
                <span>
                  速度 <span className="text-foreground">{formatSpeed(stats?.downloadSpeed ?? 0)}</span>
                </span>
                <span>
                  已下载 {formatBytes(stats?.downloaded ?? 0)} / {formatBytes(stats?.length ?? activeItem.sizeBytes)}
                </span>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {searchError && (
        <ErrorState
          message={searchError}
          onRetry={() => void runSearch(input || initialQuery, source, parseEpisodeInput(episodeInput))}
        />
      )}

      {errors.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          {errors.join('；')}
        </p>
      )}

      {searchedEpisode && episodeMatched === false && !loading && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          标题中没有匹配第 {searchedEpisode} 集的结果，已显示全部种子；可在播放器中手动选择文件。
        </p>
      )}

      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-xl border border-outline-variant p-3">
              <Skeleton className="h-4 w-4/5 rounded-md" />
              <Skeleton className="ml-auto h-8 w-24 rounded-md" />
            </div>
          ))}
        </div>
      )}

      {!loading && searched && items.length === 0 && !searchError && (
        <EmptyState
          title="没有找到 BT 资源"
          description="换个关键词或集数，或切换到蜜柑计划 / 动漫花园单独搜索。"
          icon={<FlaskConical className="size-6" />}
        />
      )}

      {!searched && (
        <EmptyState
          title="搜索 BT 资源"
          description="输入关键词（可选集数）后从蜜柑计划与动漫花园获取最新种子，点击“边下边看”尝试浏览器内流式播放。"
          icon={<FlaskConical className="size-6" />}
        />
      )}

      {items.length > 0 && (
        <motion.ul variants={listVariants} initial="hidden" animate="show" className="space-y-3">
          {items.map((item) => (
            <motion.li
              key={item.id}
              variants={listItemVariants}
              className={cn(
                'rounded-xl border p-3 transition-colors',
                activeItem?.id === item.id
                  ? 'border-primary/60 bg-surface-container'
                  : 'border-outline-variant bg-surface-container-low hover:bg-surface-container',
              )}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-medium">{item.title}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{sourceLabel(item.source)}</span>
                    <span>· {formatBytes(item.sizeBytes)}</span>
                    {formatDate(item.pubDate) && <span>· {formatDate(item.pubDate)}</span>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" onClick={() => playItem(item)}>
                    <Play aria-hidden />
                    边下边看
                  </Button>
                  <CopyButton value={item.magnet} />
                  {item.pageUrl && (
                    <Button asChild size="icon-sm" variant="ghost" aria-label="打开资源页面">
                      <a href={item.pageUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink aria-hidden />
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </motion.li>
          ))}
        </motion.ul>
      )}
    </div>
  );
};
