import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { Search as SearchIcon, SearchX } from 'lucide-react';
import { searchSubjects } from '@/data/bangumi/repository';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import type { BangumiSubject } from '@/shared/types';
import { AnimeCard } from '@/components/AnimeCard';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/States';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Spinner } from '@/components/ui/spinner';
import { TextAnimate } from '@/components/ui/text-animate';
import { gridItemVariants, gridVariants } from '@/lib/motion';

const PAGE_SIZE = 20;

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
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <TextAnimate
          as="h1"
          text="搜索番剧"
          className="text-2xl font-semibold tracking-tight md:text-3xl"
        />
        <p className="mt-1.5 text-sm text-muted-foreground">
          从 Bangumi 数据库搜索番剧，查看详情并选择片源观看。
        </p>
      </header>

      <form onSubmit={submit} role="search" className="flex w-full max-w-2xl items-center gap-2">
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
            className="h-10 pl-9"
          />
        </div>
        <Button type="submit" disabled={status === 'loading'} className="h-10">
          {status === 'loading' && <Spinner className="size-4" />}
          搜索
        </Button>
      </form>

      {status === 'loading' && <CardSkeleton count={12} />}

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
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              找到约 <RollingNumber value={total} className="text-foreground" /> 条结果
            </p>
            {results.length > 0 && (
              <span className="text-xs text-muted-foreground">已显示 {results.length} 条</span>
            )}
          </div>

          {results.length === 0 ? (
            <EmptyState
              title="没有找到相关结果"
              description="换个关键词试试，或者检查网络连接。"
              icon={<SearchX className="size-6" />}
            />
          ) : (
            <>
              <motion.div
                key={`${q}-${nonce}`}
                variants={gridVariants}
                initial="hidden"
                animate="show"
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
              >
                {results.map((subject) => (
                  <motion.div key={subject.id} variants={gridItemVariants}>
                    <AnimeCard subject={subject} />
                  </motion.div>
                ))}
              </motion.div>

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
