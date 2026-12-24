import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { Search as SearchIcon, SearchX, Star } from 'lucide-react';
import { searchSubjects } from '@/data/bangumi/repository';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import type { BangumiSubject } from '@/shared/types';
import {
  formatDate,
  subjectDate,
  subjectImage,
  subjectScore,
  subjectSummary,
  subjectTitle,
  subjectTotalEpisodes,
} from '@/shared/bangumi';
import { EmptyState, ErrorState } from '@/components/States';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { TextAnimate } from '@/components/ui/text-animate';
import { listItemVariants, listVariants } from '@/lib/motion';

const PAGE_SIZE = 20;

const ResultRow: React.FC<{ subject: BangumiSubject }> = ({ subject }) => {
  const title = subjectTitle(subject);
  const image = subjectImage(subject, 'large');
  const score = subjectScore(subject);
  const summary = subjectSummary(subject);
  const date = formatDate(subjectDate(subject));
  const total = subjectTotalEpisodes(subject);

  return (
    <motion.li variants={listItemVariants}>
      <Link
        to={`/subject/${subject.id}`}
        className="group flex flex-col gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:flex-row"
      >
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-surface-container-high sm:w-64">
          {image ? (
            <img
              src={image}
              alt={title}
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition-opacity duration-200 group-hover:opacity-90"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-2xl font-semibold text-muted-foreground">
              {title.slice(0, 1)}
            </div>
          )}
          {score != null && (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-medium text-white">
              <Star className="size-3 text-primary" fill="currentColor" aria-hidden />
              {score.toFixed(1)}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="line-clamp-2 text-base font-medium leading-snug">{title}</h2>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span>Bangumi</span>
            {date && <span>· {date}</span>}
            {total > 0 && <span>· 共 {total} 集</span>}
            {subject.rating?.rank ? <span>· 排名 #{subject.rating.rank}</span> : null}
          </p>
          {summary && (
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{summary}</p>
          )}
        </div>
      </Link>
    </motion.li>
  );
};

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q')?.trim() ?? '';

  const [input, setInput] = useState(q);
  const [results, setResults] = useState<BangumiSubject[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nonce, setNonce] = useState(0);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setInput(q);
  }, [q]);

  useEffect(() => {
    loadMoreAbortRef.current?.abort();
    setLoadingMore(false);
    if (!q) {
      setResults([]);
      setTotal(0);
      setStatus('idle');
      setError(null);
      return;
    }

    const controller = new AbortController();
    setStatus('loading');
    setError(null);
    setResults([]);

    searchSubjects(q, { limit: PAGE_SIZE, offset: 0, signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setResults(res.data);
        setTotal(res.total);
        setStatus('done');
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        setError(toErrorMessage(err, '搜索失败'));
        setStatus('error');
      });

    return () => controller.abort();
  }, [q, nonce]);

  useEffect(() => {
    return () => loadMoreAbortRef.current?.abort();
  }, []);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const keyword = input.trim();
    if (!keyword) return;
    if (keyword === q) {
      setNonce((n) => n + 1);
    } else {
      setSearchParams({ q: keyword });
    }
  };

  const loadMore = async () => {
    if (loadingMore || status !== 'done' || results.length >= total) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);
    try {
      const res = await searchSubjects(q, {
        limit: PAGE_SIZE,
        offset: results.length,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResults((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...res.data.filter((s) => !seen.has(s.id))];
      });
      setTotal(res.total);
    } catch (err) {
      if (!isAbortError(err)) setError(toErrorMessage(err, '加载更多失败'));
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <TextAnimate
            as="h1"
            text="搜索"
            className="text-xl font-semibold tracking-tight md:text-2xl"
          />
          <p className="mt-1 text-sm text-muted-foreground">
            {q ? `“${q}” 的搜索结果` : '从 Bangumi 数据库搜索番剧，查看详情并选择片源观看。'}
          </p>
        </div>
      </header>

      <form onSubmit={submit} role="search" className="flex items-center gap-2 md:hidden">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="输入番剧名称..."
            autoComplete="off"
            aria-label="搜索关键词"
            className="h-10 rounded-full pl-9"
          />
        </div>
        <Button type="submit" disabled={status === 'loading'} className="h-10 rounded-full">
          {status === 'loading' && <Spinner className="size-4" />}
          搜索
        </Button>
      </form>

      {status === 'loading' && (
        <div className="space-y-5">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex flex-col gap-3 sm:flex-row">
              <Skeleton className="aspect-video w-full shrink-0 rounded-xl sm:w-64" />
              <div className="flex-1 space-y-2 py-1">
                <Skeleton className="h-4 w-3/4 rounded-md" />
                <Skeleton className="h-3 w-1/2 rounded-md" />
                <Skeleton className="h-3 w-full rounded-md" />
              </div>
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <ErrorState message={error ?? '搜索失败'} onRetry={() => setNonce((n) => n + 1)} />
      )}

      {status === 'idle' && (
        <EmptyState
          title="搜索你喜欢的番剧"
          description="输入关键词，从 Bangumi 数据库中找到条目后即可开始观看。"
          icon={<SearchIcon className="size-6" />}
        />
      )}

      {status === 'done' && (
        <section className="space-y-4">
          <p className="text-xs text-muted-foreground">
            找到约 <RollingNumber value={total} className="text-foreground" /> 条结果
            {results.length > 0 && ` · 已显示 ${results.length} 条`}
          </p>

          {results.length === 0 ? (
            <EmptyState
              title="没有找到相关结果"
              description="换个关键词试试，或者检查网络连接。"
              icon={<SearchX className="size-6" />}
            />
          ) : (
            <>
              <motion.ul
                key={`${q}-${nonce}`}
                variants={listVariants}
                initial="hidden"
                animate="show"
                className="space-y-5"
              >
                {results.map((subject) => (
                  <ResultRow key={subject.id} subject={subject} />
                ))}
              </motion.ul>

              {results.length < total && (
                <div className="flex justify-center pt-2">
                  <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
                    {loadingMore && <Spinner className="size-4" />}
                    {loadingMore ? '加载中...' : '加载更多'}
                  </Button>
                </div>
              )}
            </>
          )}

          {error && <p className="text-center text-xs text-destructive">{error}</p>}
        </section>
      )}
    </div>
  );
};
