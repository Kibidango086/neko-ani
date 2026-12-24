import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Play,
  RefreshCw,
  Server,
  Star,
} from 'lucide-react';
import { useSettings } from '@/core/settings';
import { getSubject } from '@/data/bangumi/repository';
import {
  extractVideoUrl,
  getEpisodes,
  getPlaybackHeaders,
  searchSources,
} from '@/data/sources/service';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import {
  formatDate,
  subjectDate,
  subjectImage,
  subjectScore,
  subjectSubtitle,
  subjectSummary,
  subjectTitle,
  subjectTotalEpisodes,
} from '@/shared/bangumi';
import type { BangumiSubject, VideoEpisode, VideoSourceResult } from '@/shared/types';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { Button } from '@/components/ui/button';
import { Expandable, ExpandableContent } from '@/components/ui/expandable';
import { Spinner } from '@/components/ui/spinner';
import { WatchStatus } from '@/features/watch/WatchStatus';
import { useWatchStatus } from '@/features/watch/useWatchStatus';
import { VideoPlayer } from '@/mechanisms/player/VideoPlayer';
import { gridItemVariants, gridVariants, listItemVariants, listVariants } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface SourceProgress {
  sourceName: string;
  sourceTier: number;
  status: 'searching' | 'done' | 'error';
  count: number;
  error?: string;
}

function mergeSourceResults(prev: VideoSourceResult[], incoming: VideoSourceResult[]): VideoSourceResult[] {
  const seen = new Set(prev.map((r) => `${r.sourceName}\u0000${r.url}`));
  const next = [...prev];
  for (const item of incoming) {
    const key = `${item.sourceName}\u0000${item.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(item);
  }
  return next.sort(
    (a, b) =>
      a.sourceTier - b.sourceTier ||
      a.sourceName.localeCompare(b.sourceName) ||
      a.title.localeCompare(b.title),
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export const DetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const parsedId = id ? Number.parseInt(id, 10) : Number.NaN;
  const validId = Number.isFinite(parsedId) && parsedId > 0;
  const subjectId = validId ? parsedId : null;

  const { settings, mediaSources } = useSettings();
  const token = settings.bangumiToken.trim();
  const watch = useWatchStatus(subjectId, token);

  /* ------------------------------- 条目信息 ------------------------------- */
  const [subject, setSubject] = useState<BangumiSubject | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subjectNonce, setSubjectNonce] = useState(0);
  const [summaryExpanded, setSummaryExpanded] = useState(false);

  useEffect(() => {
    if (subjectId == null) {
      setLoading(false);
      setLoadError('无效的条目 ID');
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setSubject(null);

    getSubject(subjectId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setSubject(data);
      })
      .catch((error) => {
        if (!isAbortError(error) && !controller.signal.aborted) {
          setLoadError(toErrorMessage(error, '加载条目信息失败'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [subjectId, subjectNonce]);

  /* ------------------------------- 片源搜索 ------------------------------- */
  const [sourceProgress, setSourceProgress] = useState<SourceProgress[]>([]);
  const [sourceResults, setSourceResults] = useState<VideoSourceResult[]>([]);
  const [searchingSources, setSearchingSources] = useState(false);
  const [sourceSearched, setSourceSearched] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  /* ------------------------------- 剧集/播放 ------------------------------- */
  const [selectedResult, setSelectedResult] = useState<VideoSourceResult | null>(null);
  const [episodes, setEpisodes] = useState<VideoEpisode[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<string | undefined>(undefined);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [episodesError, setEpisodesError] = useState<string | null>(null);
  const selectAbortRef = useRef<AbortController | null>(null);

  const [currentEpisode, setCurrentEpisode] = useState<VideoEpisode | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const playAbortRef = useRef<AbortController | null>(null);
  const playerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      selectAbortRef.current?.abort();
      playAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!currentEpisode) return;
    playerRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [currentEpisode, reduceMotion]);

  const setWatchProgress = watch.setProgress;

  const handleSearchSources = useCallback(async () => {
    if (!subject) return;
    if (mediaSources.length === 0) {
      setSourceError('尚未配置片源，请先在设置中导入订阅 JSON');
      setSourceSearched(true);
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchingSources(true);
    setSourceError(null);
    setSourceSearched(true);
    setSourceResults([]);
    setSourceProgress(
      mediaSources.map((source) => ({
        sourceName: source.arguments.name,
        sourceTier: source.arguments.tier ?? 100,
        status: 'searching' as const,
        count: 0,
      })),
    );

    const keyword = subjectTitle(subject);
    try {
      const results = await searchSources(mediaSources, keyword, {
        signal: controller.signal,
        onUpdate: (update) => {
          if (controller.signal.aborted) return;
          setSourceProgress((prev) =>
            prev.map((item) =>
              item.sourceName === update.sourceName
                ? {
                    sourceName: update.sourceName,
                    sourceTier: update.sourceTier,
                    status: update.status,
                    count: update.results.length,
                    error: update.error,
                  }
                : item,
            ),
          );
          if (update.status === 'done' && update.results.length > 0) {
            setSourceResults((prev) => mergeSourceResults(prev, update.results));
          }
        },
      });
      if (!controller.signal.aborted) {
        setSourceResults((prev) => mergeSourceResults(prev, results));
      }
    } catch (error) {
      if (!isAbortError(error) && !controller.signal.aborted) {
        setSourceError(toErrorMessage(error, '搜索片源失败'));
      }
    } finally {
      if (!controller.signal.aborted) setSearchingSources(false);
    }
  }, [subject, mediaSources]);

  const handleSelectSource = useCallback(
    async (result: VideoSourceResult) => {
      const source = mediaSources.find((s) => s.arguments.name === result.sourceName);
      selectAbortRef.current?.abort();
      playAbortRef.current?.abort();
      const controller = new AbortController();
      selectAbortRef.current = controller;

      setSelectedResult(result);
      setEpisodes([]);
      setSelectedChannel(undefined);
      setEpisodesError(null);
      setLoadingEpisodes(true);
      setCurrentEpisode(null);
      setVideoUrl(null);
      setVideoError(null);
      setLoadingVideo(false);

      if (!source) {
        setLoadingEpisodes(false);
        setEpisodesError('找不到对应的片源配置，请检查设置');
        return;
      }

      try {
        const eps = await getEpisodes(source, result.url, controller.signal);
        if (controller.signal.aborted) return;
        setEpisodes(eps);
        const firstChannel = eps.find((ep) => ep.channel)?.channel;
        setSelectedChannel(firstChannel);
        if (eps.length === 0) {
          setEpisodesError('没有解析到剧集，可能是片源规则已失效');
        }
      } catch (error) {
        if (!isAbortError(error) && !controller.signal.aborted) {
          setEpisodesError(toErrorMessage(error, '加载剧集失败'));
        }
      } finally {
        if (!controller.signal.aborted) setLoadingEpisodes(false);
      }
    },
    [mediaSources],
  );

  const handlePlayEpisode = useCallback(
    async (episode: VideoEpisode) => {
      if (!selectedResult) return;
      const source = mediaSources.find((s) => s.arguments.name === selectedResult.sourceName);
      if (!source) {
        setVideoError('找不到对应的片源配置，请检查设置');
        return;
      }

      playAbortRef.current?.abort();
      const controller = new AbortController();
      playAbortRef.current = controller;

      setCurrentEpisode(episode);
      setLoadingVideo(true);
      setVideoUrl(null);
      setVideoError(null);

      try {
        const url = await extractVideoUrl(
          source,
          episode,
          settings.browserlessKeys,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        if (!url) {
          setVideoError('未能解析到视频地址，请尝试其他剧集或片源');
          return;
        }

        setVideoUrl(url);

        if (settings.autoSyncProgress && token) {
          const parsed = Number.parseFloat(episode.sort ?? '');
          if (Number.isFinite(parsed) && parsed > 0) {
            void setWatchProgress(Math.floor(parsed)).catch(() => {
              /* 进度同步失败不影响播放，错误展示在追番卡片中 */
            });
          }
        }
      } catch (error) {
        if (!isAbortError(error) && !controller.signal.aborted) {
          setVideoError(toErrorMessage(error, '视频解析失败'));
        }
      } finally {
        if (!controller.signal.aborted) setLoadingVideo(false);
      }
    },
    [
      selectedResult,
      mediaSources,
      settings.browserlessKeys,
      settings.autoSyncProgress,
      token,
      setWatchProgress,
    ],
  );

  const handleSwitchSource = () => {
    selectAbortRef.current?.abort();
    playAbortRef.current?.abort();
    setSelectedResult(null);
    setEpisodes([]);
    setSelectedChannel(undefined);
    setEpisodesError(null);
    setLoadingEpisodes(false);
    setCurrentEpisode(null);
    setVideoUrl(null);
    setVideoError(null);
    setLoadingVideo(false);
  };

  const channels = useMemo(() => {
    const list: string[] = [];
    for (const ep of episodes) {
      if (ep.channel && !list.includes(ep.channel)) list.push(ep.channel);
    }
    return list;
  }, [episodes]);

  const visibleEpisodes = useMemo(
    () => (selectedChannel ? episodes.filter((ep) => ep.channel === selectedChannel) : episodes),
    [episodes, selectedChannel],
  );

  const currentEpisodeIndex = useMemo(() => {
    if (!currentEpisode) return -1;
    return visibleEpisodes.findIndex((ep) => ep.url === currentEpisode.url);
  }, [visibleEpisodes, currentEpisode]);

  const nextEpisode =
    currentEpisodeIndex >= 0 && currentEpisodeIndex < visibleEpisodes.length - 1
      ? visibleEpisodes[currentEpisodeIndex + 1]
      : null;

  const playbackHeaders = useMemo(() => {
    if (!selectedResult || !currentEpisode) return undefined;
    const source = mediaSources.find((s) => s.arguments.name === selectedResult.sourceName);
    return source ? getPlaybackHeaders(source, currentEpisode.url) : undefined;
  }, [selectedResult, currentEpisode, mediaSources]);

  if (loading) {
    return <LoadingState className="min-h-[50vh]" label="加载条目信息..." />;
  }

  if (!validId || loadError || !subject) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <ErrorState
          message={loadError ?? '条目不存在'}
          onRetry={validId ? () => setSubjectNonce((n) => n + 1) : undefined}
        />
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => navigate('/')}>
            <ArrowLeft aria-hidden />
            返回首页
          </Button>
        </div>
      </div>
    );
  }

  const title = subjectTitle(subject);
  const subtitle = subjectSubtitle(subject);
  const poster = subjectImage(subject, 'large');
  const score = subjectScore(subject);
  const totalEpisodes = subjectTotalEpisodes(subject);
  const summary = subjectSummary(subject);
  const date = formatDate(subjectDate(subject));
  const tags = subject.tags?.slice(0, 8) ?? [];
  const metaParts = [
    date,
    totalEpisodes > 0 ? `共 ${totalEpisodes} 集` : null,
    subject.rating?.rank ? `Bangumi 排名 #${subject.rating.rank}` : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-5xl space-y-8 pb-8">
      {/* 返回与标题 */}
      <div className="flex items-center gap-3">
        <Button
          size="icon"
          variant="ghost"
          aria-label="返回上一页"
          onClick={() => navigate(-1)}
        >
          <ArrowLeft aria-hidden />
        </Button>
        <p className="truncate text-sm text-muted-foreground">{title}</p>
      </div>

      {/* 条目信息 */}
      <section className="grid gap-6 md:grid-cols-[200px_1fr] md:gap-8">
        <div className="mx-auto w-40 md:mx-0 md:w-full">
          <div className="aspect-[3/4] overflow-hidden rounded-lg border border-border bg-secondary">
            {poster ? (
              <img
                src={poster}
                alt={title}
                className="size-full object-cover"
                loading="eager"
                decoding="async"
              />
            ) : (
              <div className="flex size-full items-center justify-center text-4xl font-semibold text-muted-foreground">
                {title.slice(0, 1)}
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {score != null && (
              <span className="inline-flex items-center gap-1 text-foreground">
                <Star className="size-4 text-primary" fill="currentColor" aria-hidden />
                {score.toFixed(1)}
              </span>
            )}
            {metaParts.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </div>

          {tags.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {tags.map((tag) => `#${tag.name}`).join('  ')}
            </p>
          )}

          {summary && (
            <div className="space-y-1">
              <p
                className={cn(
                  'whitespace-pre-line text-sm leading-relaxed text-muted-foreground',
                  !summaryExpanded && 'line-clamp-4',
                )}
              >
                {summary}
              </p>
              {summary.length > 160 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="-ml-3 h-7"
                  onClick={() => setSummaryExpanded((v) => !v)}
                >
                  {summaryExpanded ? (
                    <>
                      收起 <ChevronUp aria-hidden />
                    </>
                  ) : (
                    <>
                      展开全部 <ChevronDown aria-hidden />
                    </>
                  )}
                </Button>
              )}
            </div>
          )}

          <WatchStatus subject={subject} watch={watch} />

          {!selectedResult && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {mediaSources.length > 0 ? (
                <Button
                  size="lg"
                  disabled={searchingSources}
                  onClick={() => void handleSearchSources()}
                >
                  {searchingSources ? <Spinner className="size-4" /> : <Play aria-hidden />}
                  {searchingSources ? '正在搜索片源...' : '开始观看'}
                </Button>
              ) : (
                <Button variant="outline" onClick={() => navigate('/settings')}>
                  <Server aria-hidden />
                  尚未配置片源，前往设置导入
                </Button>
              )}
              {sourceSearched && !searchingSources && (
                <Button size="sm" variant="ghost" onClick={() => void handleSearchSources()}>
                  <RefreshCw aria-hidden />
                  重新搜索
                </Button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 片源搜索结果 */}
      {!selectedResult && (
        <Expandable expanded={sourceSearched}>
          <ExpandableContent>
            <section className="space-y-4 border-t border-border pt-6" aria-label="选择片源">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">选择片源</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">关键词：{title}</p>
                </div>
                {searchingSources && (
                  <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <Spinner className="size-3.5" />
                    正在搜索 {mediaSources.length} 个片源...
                  </span>
                )}
              </div>

              {sourceProgress.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {sourceProgress.map((item) => (
                    <li
                      key={item.sourceName}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <span className="truncate text-foreground">{item.sourceName}</span>
                      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                        {item.status === 'searching' && (
                          <>
                            <Spinner className="size-3" />
                            搜索中
                          </>
                        )}
                        {item.status === 'done' && <>{item.count} 条结果</>}
                        {item.status === 'error' && (
                          <span className="text-destructive" title={item.error}>
                            搜索失败
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {sourceError && (
                <p className="flex items-center gap-2 text-sm text-destructive">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  {sourceError}
                </p>
              )}

              {sourceResults.length > 0 && (
                <motion.ul
                  variants={listVariants}
                  initial="hidden"
                  animate="show"
                  className="divide-y divide-border rounded-lg border border-border"
                >
                  {sourceResults.map((result) => (
                    <motion.li key={`${result.sourceName}-${result.url}`} variants={listItemVariants}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSource(result)}
                        className="flex w-full items-center justify-between gap-4 px-3 py-3 text-left transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{result.title}</span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {result.sourceName} · {hostOf(result.url)}
                          </span>
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                    </motion.li>
                  ))}
                </motion.ul>
              )}

              {!searchingSources && !sourceError && sourceResults.length === 0 && (
                <EmptyState
                  title="没有找到可用片源"
                  description="可以尝试重新搜索，或检查油猴脚本与片源配置是否正常。"
                  action={
                    <Button variant="outline" onClick={() => void handleSearchSources()}>
                      <RefreshCw aria-hidden />
                      重新搜索
                    </Button>
                  }
                />
              )}
            </section>
          </ExpandableContent>
        </Expandable>
      )}

      {/* 播放器 */}
      <AnimatePresence initial={false}>
        {selectedResult && currentEpisode && (
          <motion.section
            key="player"
            ref={playerRef}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden rounded-lg border border-border bg-black"
          >
            <div className="relative aspect-video w-full bg-black">
              {loadingVideo && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/70">
                  <Spinner className="size-7 text-white" />
                  <p className="text-sm text-white">正在解析视频地址...</p>
                </div>
              )}

              {!loadingVideo && videoError && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-card p-6">
                  <div className="max-w-md space-y-3 text-center">
                    <AlertTriangle className="mx-auto size-6 text-destructive" aria-hidden />
                    <p className="text-sm text-muted-foreground">{videoError}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => void handlePlayEpisode(currentEpisode)}>
                        重试解析
                      </Button>
                      <Button size="sm" variant="outline" onClick={handleSwitchSource}>
                        更换片源
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {!loadingVideo && !videoError && videoUrl && (
                <VideoPlayer src={videoUrl} headers={playbackHeaders} />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{currentEpisode.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {selectedResult.sourceName}
                  {currentEpisode.channel ? ` · ${currentEpisode.channel}` : ''} ·{' '}
                  {hostOf(selectedResult.url)}
                </p>
              </div>
              {nextEpisode && (
                <Button size="sm" onClick={() => void handlePlayEpisode(nextEpisode)}>
                  下一集
                </Button>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* 剧集列表 */}
      {selectedResult && (
        <section className="space-y-4 rounded-lg border border-border p-4" aria-label="剧集列表">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{selectedResult.sourceName}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {hostOf(selectedResult.url)}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={handleSwitchSource}>
              更换片源
            </Button>
          </div>

          {loadingEpisodes ? (
            <LoadingState label="正在解析剧集..." />
          ) : episodesError ? (
            <ErrorState
              message={episodesError}
              onRetry={() => void handleSelectSource(selectedResult)}
            />
          ) : episodes.length === 0 ? (
            <EmptyState title="没有可播放的剧集" description="换一个片源试试。" />
          ) : (
            <>
              {channels.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {channels.map((channel) => {
                    const active = selectedChannel === channel;
                    return (
                      <button
                        key={channel}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedChannel(channel)}
                        className={cn(
                          'relative rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                          active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="channel-active"
                            className="absolute inset-0 rounded-md bg-secondary"
                            transition={{ type: 'spring', bounce: 0.1, duration: 0.3 }}
                          />
                        )}
                        <span className="relative z-10">{channel}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <p className="text-xs text-muted-foreground">共 {visibleEpisodes.length} 集</p>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedChannel ?? 'all'}
                  variants={gridVariants}
                  initial="hidden"
                  animate="show"
                  exit={{ opacity: 0 }}
                  className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8"
                >
                  {visibleEpisodes.map((episode) => {
                    const active = currentEpisode?.url === episode.url;
                    return (
                      <motion.button
                        key={episode.url}
                        type="button"
                        variants={gridItemVariants}
                        aria-label={episode.title}
                        aria-pressed={active}
                        onClick={() => void handlePlayEpisode(episode)}
                        className={cn(
                          'h-9 rounded-md border px-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border text-foreground hover:bg-secondary',
                        )}
                      >
                        {episode.sort || episode.title}
                      </motion.button>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </>
          )}
        </section>
      )}
    </div>
  );
};
