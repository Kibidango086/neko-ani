import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Chip,
  Spinner,
} from '@heroui/react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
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
import { WatchStatus } from '@/features/watch/WatchStatus';
import { useWatchStatus } from '@/features/watch/useWatchStatus';
import { VideoPlayer } from '@/mechanisms/player/VideoPlayer';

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
    playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [currentEpisode]);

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
          <Button variant="secondary" onPress={() => navigate('/')}>
            <ArrowLeft size={16} aria-hidden />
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

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-8">
      {/* 返回与标题 */}
      <div className="flex items-center gap-3">
        <Button
          isIconOnly
          variant="secondary"
          aria-label="返回上一页"
          onPress={() => navigate(-1)}
        >
          <ArrowLeft size={20} aria-hidden />
        </Button>
        <h2 className="truncate text-lg font-medium text-muted">{title}</h2>
      </div>

      {/* 条目信息 */}
      <section className="grid gap-6 md:grid-cols-[220px_1fr] md:gap-8">
        <div className="relative mx-auto w-44 md:mx-0 md:w-full">
          <Card className="aspect-[3/4] overflow-hidden rounded-3xl p-0 shadow-2xl">
            {poster ? (
              <img
                src={poster}
                alt={title}
                className="h-full w-full object-cover"
                loading="eager"
                decoding="async"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-surface-secondary text-4xl font-bold text-muted">
                {title.slice(0, 1)}
              </div>
            )}
          </Card>
          {score != null && (
            <Chip
              color="warning"
              variant="primary"
              size="lg"
              className="absolute -bottom-3 -right-3 font-bold shadow-xl ring-4 ring-background"
            >
              <Star size={15} fill="currentColor" aria-hidden />
              <Chip.Label>{score.toFixed(1)}</Chip.Label>
            </Chip>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <div>
            <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
            {subtitle && <p className="mt-1.5 text-base text-muted">{subtitle}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            {date && (
              <Chip size="sm" variant="soft" color="accent">
                {date}
              </Chip>
            )}
            {totalEpisodes > 0 && (
              <Chip size="sm" variant="soft">
                共 {totalEpisodes} 集
              </Chip>
            )}
            {subject.rating?.rank ? (
              <Chip size="sm" variant="soft">
                Bangumi 排名 #{subject.rating.rank}
              </Chip>
            ) : null}
            {tags.map((tag) => (
              <Chip key={tag.name} size="sm" variant="soft">
                #{tag.name}
              </Chip>
            ))}
          </div>

          {summary && (
            <div className="space-y-1.5">
              <p
                className={`whitespace-pre-line text-sm leading-relaxed text-muted ${
                  summaryExpanded ? '' : 'line-clamp-4'
                }`}
              >
                {summary}
              </p>
              {summary.length > 160 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => setSummaryExpanded((v) => !v)}
                >
                  {summaryExpanded ? (
                    <>
                      收起 <ChevronUp size={14} aria-hidden />
                    </>
                  ) : (
                    <>
                      展开全部 <ChevronDown size={14} aria-hidden />
                    </>
                  )}
                </Button>
              )}
            </div>
          )}

          <WatchStatus subject={subject} watch={watch} />

          {!selectedResult && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {mediaSources.length > 0 ? (
                <Button
                  size="lg"
                  variant="primary"
                  isPending={searchingSources}
                  onPress={() => void handleSearchSources()}
                >
                  {({ isPending }) => (
                    <>
                      {isPending ? <Spinner size="sm" color="current" /> : <Play size={18} fill="currentColor" aria-hidden />}
                      {isPending ? '正在搜索片源...' : '开始观看'}
                    </>
                  )}
                </Button>
              ) : (
                <Button variant="secondary" onPress={() => navigate('/settings')}>
                  <Server size={16} aria-hidden />
                  尚未配置片源，前往设置导入
                </Button>
              )}
              {sourceSearched && !searchingSources && (
                <Button size="sm" variant="ghost" onPress={() => void handleSearchSources()}>
                  <RefreshCw size={13} aria-hidden />
                  重新搜索
                </Button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 播放器 */}
      {selectedResult && currentEpisode && (
        <section
          ref={playerRef}
          className="overflow-hidden rounded-3xl bg-black shadow-2xl ring-1 ring-border"
        >
          <div className="relative aspect-video w-full bg-black">
            {loadingVideo && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/70 backdrop-blur-sm">
                <Spinner size="lg" color="accent" />
                <p className="text-sm text-white">正在解析视频地址...</p>
              </div>
            )}

            {!loadingVideo && videoError && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface p-6">
                <Alert status="danger" className="max-w-md">
                  <Alert.Indicator>
                    <AlertTriangle size={18} aria-hidden />
                  </Alert.Indicator>
                  <Alert.Content>
                    <Alert.Title>视频解析失败</Alert.Title>
                    <Alert.Description>{videoError}</Alert.Description>
                  </Alert.Content>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="danger" onPress={() => void handlePlayEpisode(currentEpisode)}>
                      重试解析
                    </Button>
                    <Button size="sm" variant="secondary" onPress={handleSwitchSource}>
                      更换片源
                    </Button>
                  </div>
                </Alert>
              </div>
            )}

            {!loadingVideo && !videoError && videoUrl && (
              <VideoPlayer src={videoUrl} headers={playbackHeaders} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 bg-surface px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{currentEpisode.title}</p>
              <p className="text-xs text-muted">
                {selectedResult.sourceName}
                {currentEpisode.channel ? ` · ${currentEpisode.channel}` : ''} ·{' '}
                {hostOf(selectedResult.url)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {nextEpisode && (
                <Button size="sm" variant="primary" onPress={() => void handlePlayEpisode(nextEpisode)}>
                  下一集
                </Button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 片源搜索结果 */}
      {!selectedResult && sourceSearched && (
        <Card className="gap-4 p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold">选择片源</h3>
              <p className="text-xs text-muted">关键词：{title}</p>
            </div>
            {searchingSources && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-accent">
                <Spinner size="sm" color="accent" />
                正在搜索 {mediaSources.length} 个片源...
              </span>
            )}
          </div>

          {sourceProgress.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {sourceProgress.map((item) => (
                <Chip
                  key={item.sourceName}
                  size="sm"
                  variant="soft"
                  color={
                    item.status === 'error' ? 'danger' : item.status === 'done' ? 'default' : 'accent'
                  }
                  title={item.error}
                >
                  {item.status === 'searching' && <Spinner size="sm" color="current" />}
                  {item.status === 'error' && <AlertTriangle size={11} aria-hidden />}
                  {item.sourceName}
                  {item.status === 'done' && <span className="opacity-70">{item.count}</span>}
                </Chip>
              ))}
            </div>
          )}

          {sourceError && (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{sourceError}</Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          {sourceResults.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {sourceResults.map((result) => (
                <Button
                  key={`${result.sourceName}-${result.url}`}
                  variant="secondary"
                  className="h-auto w-full flex-col items-stretch gap-2 whitespace-normal p-4 text-left"
                  onPress={() => void handleSelectSource(result)}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="line-clamp-2 font-medium">{result.title}</span>
                    <Chip size="sm" color="accent" variant="soft" className="shrink-0">
                      {result.sourceName}
                    </Chip>
                  </span>
                  <span className="truncate font-mono text-[11px] text-muted">
                    {hostOf(result.url)}
                  </span>
                </Button>
              ))}
            </div>
          )}

          {!searchingSources && !sourceError && sourceResults.length === 0 && (
            <EmptyState
              title="没有找到可用片源"
              description="可以尝试重新搜索，或检查油猴脚本与片源配置是否正常。"
              action={
                <Button variant="primary" onPress={() => void handleSearchSources()}>
                  <RefreshCw size={14} aria-hidden />
                  重新搜索
                </Button>
              }
            />
          )}
        </Card>
      )}

      {/* 剧集列表 */}
      {selectedResult && (
        <Card className="gap-4 p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Database size={20} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-widest text-muted">
                  当前片源
                </p>
                <p className="truncate font-bold">
                  {selectedResult.sourceName}
                  <span className="ml-2 text-xs font-normal text-muted">
                    {hostOf(selectedResult.url)}
                  </span>
                </p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onPress={handleSwitchSource}>
              <ExternalLink size={15} aria-hidden />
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
                <div className="flex flex-wrap gap-2">
                  {channels.map((channel) => (
                    <Button
                      key={channel}
                      size="sm"
                      variant={selectedChannel === channel ? 'primary' : 'tertiary'}
                      onPress={() => setSelectedChannel(channel)}
                    >
                      {channel}
                    </Button>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted">共 {visibleEpisodes.length} 集</p>
              <div className="grid max-h-96 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {visibleEpisodes.map((episode) => {
                  const active = currentEpisode?.url === episode.url;
                  return (
                    <Button
                      key={episode.url}
                      size="sm"
                      aria-label={episode.title}
                      variant={active ? 'primary' : 'secondary'}
                      className="w-full"
                      onPress={() => void handlePlayEpisode(episode)}
                    >
                      {episode.sort || episode.title}
                    </Button>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  );
};
