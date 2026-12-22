import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, SearchField } from '@heroui/react';
import { Loader2, Search as SearchIcon, SearchX } from 'lucide-react';
import { searchSubjects } from '@/data/bangumi/repository';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import type { BangumiSubject } from '@/shared/types';
import { AnimeCard } from '@/components/AnimeCard';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/States';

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
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Bangumi</p>
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">搜索番剧</h1>
      </header>

      <form onSubmit={submit} role="search" className="mx-auto flex w-full max-w-2xl items-end gap-2">
        <SearchField value={input} onChange={setInput} aria-label="搜索关键词" className="flex-1">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="输入番剧名称..." autoComplete="off" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <Button type="submit" variant="primary" isPending={status === 'loading'}>
          {({ isPending }) => (
            <>
              {isPending && <Loader2 className="animate-spin" size={16} aria-hidden />}
              搜索
            </>
          )}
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
          icon={<SearchIcon size={24} aria-hidden />}
        />
      )}

      {status === 'done' && (
        <section className="space-y-5">
          <div className="flex items-center justify-between px-1">
            <p className="text-sm text-muted">
              找到约 <span className="font-medium text-foreground">{total}</span> 条结果
            </p>
            {results.length > 0 && (
              <span className="text-xs text-muted">已显示 {results.length} 条</span>
            )}
          </div>

          {results.length === 0 ? (
            <EmptyState
              title="没有找到相关结果"
              description="换个关键词试试，或者检查网络连接。"
              icon={<SearchX size={24} aria-hidden />}
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {results.map((subject) => (
                  <AnimeCard key={subject.id} subject={subject} />
                ))}
              </div>

              {results.length < total && (
                <div className="flex justify-center pt-2">
                  <Button variant="secondary" isPending={loadingMore} onPress={() => void loadMore()}>
                    {loadingMore ? '加载中...' : '加载更多'}
                  </Button>
                </div>
              )}
            </>
          )}

          {error && <p className="text-center text-xs text-danger">{error}</p>}
        </section>
      )}
    </div>
  );
};
