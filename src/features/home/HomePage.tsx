import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Tabs } from '@heroui/react';
import { CalendarDays, ListVideo, RefreshCw, Search, UserRound } from 'lucide-react';
import { useSettings } from '@/core/settings';
import { getCalendar, getMe, getUserCollections } from '@/data/bangumi/repository';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import { subjectTotalEpisodes, todayWeekdayId, WEEKDAYS } from '@/shared/bangumi';
import type { BangumiCalendarDay, BangumiCollection, CollectionType } from '@/shared/types';
import { AnimeCard } from '@/components/AnimeCard';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/States';

type HomeTab = 'calendar' | 'collection';
type CollectionFilter = 'all' | CollectionType;

const COLLECTION_FILTERS: Array<{ value: CollectionFilter; label: string }> = [
  { value: 3, label: '在看' },
  { value: 1, label: '想看' },
  { value: 2, label: '看过' },
  { value: 4, label: '搁置' },
  { value: 5, label: '抛弃' },
  { value: 'all', label: '全部' },
];

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const token = settings.bangumiToken.trim();
  const [tab, setTab] = useState<HomeTab>('calendar');

  /* ------------------------------- 放送日历 ------------------------------- */
  const [calendar, setCalendar] = useState<BangumiCalendarDay[]>([]);
  const [calLoading, setCalLoading] = useState(true);
  const [calError, setCalError] = useState<string | null>(null);
  const [calNonce, setCalNonce] = useState(0);
  const today = useMemo(() => todayWeekdayId(), []);
  const [selectedDay, setSelectedDay] = useState(today);

  useEffect(() => {
    const controller = new AbortController();
    setCalLoading(true);
    setCalError(null);
    getCalendar(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCalendar(data);
      })
      .catch((error) => {
        if (!isAbortError(error) && !controller.signal.aborted) {
          setCalError(toErrorMessage(error, '加载放送日历失败'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCalLoading(false);
      });
    return () => controller.abort();
  }, [calNonce]);

  const countByDay = useMemo(() => {
    const map = new Map<number, number>();
    for (const day of calendar) map.set(day.weekday.id, day.items?.length ?? 0);
    return map;
  }, [calendar]);

  const dayItems = useMemo(() => {
    const found = calendar.find((d) => d.weekday.id === selectedDay);
    return found?.items ?? [];
  }, [calendar, selectedDay]);

  /* ------------------------------- 我的追番 ------------------------------- */
  const [filter, setFilter] = useState<CollectionFilter>(3);
  const [collections, setCollections] = useState<BangumiCollection[]>([]);
  const [colLoading, setColLoading] = useState(false);
  const [colError, setColError] = useState<string | null>(null);
  const [colNonce, setColNonce] = useState(0);

  useEffect(() => {
    if (tab !== 'collection' || !token) return;
    const controller = new AbortController();
    setColLoading(true);
    setColError(null);

    (async () => {
      try {
        const me = await getMe(token, controller.signal);
        const res = await getUserCollections(token, me.username, {
          type: filter === 'all' ? undefined : filter,
          limit: 36,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setCollections(res.data);
      } catch (error) {
        if (!isAbortError(error) && !controller.signal.aborted) {
          setColError(toErrorMessage(error, '加载追番列表失败'));
        }
      } finally {
        if (!controller.signal.aborted) setColLoading(false);
      }
    })();

    return () => controller.abort();
  }, [tab, token, filter, colNonce]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Neko-Ani</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight md:text-4xl">
            {tab === 'calendar' ? '新番日历' : '我的追番'}
          </h1>
        </div>
        <Button variant="secondary" onPress={() => navigate('/search')}>
          <Search size={16} aria-hidden />
          搜索番剧
        </Button>
      </header>

      <Tabs
        selectedKey={tab}
        onSelectionChange={(key) => setTab(String(key) as HomeTab)}
        className="w-full"
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="首页分类">
            <Tabs.Tab id="calendar">
              <CalendarDays size={16} aria-hidden />
              放送日历
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="collection">
              <ListVideo size={16} aria-hidden />
              我的追番
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>

        <Tabs.Panel id="calendar" className="pt-5">
          <Card className="gap-5 p-4 md:p-5">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {WEEKDAYS.map((day) => {
                const active = day.id === selectedDay;
                return (
                  <Button
                    key={day.id}
                    size="sm"
                    variant={active ? 'primary' : 'secondary'}
                    onPress={() => setSelectedDay(day.id)}
                    className="shrink-0"
                  >
                    {day.label}
                    <span className="opacity-65">{countByDay.get(day.id) ?? 0}</span>
                    {day.id === today && <span className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-current" />}
                  </Button>
                );
              })}
            </div>

            {calLoading ? (
              <CardSkeleton count={12} />
            ) : calError ? (
              <ErrorState message={calError} onRetry={() => setCalNonce((n) => n + 1)} />
            ) : dayItems.length === 0 ? (
              <EmptyState
                title="这一天没有放送"
                description="换一天看看，或者稍后重试。"
                icon={<CalendarDays size={24} aria-hidden />}
              />
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {dayItems.map((subject) => (
                  <AnimeCard key={subject.id} subject={subject} />
                ))}
              </div>
            )}
          </Card>
        </Tabs.Panel>

        <Tabs.Panel id="collection" className="pt-5">
          {!token ? (
            <EmptyState
              title="登录 Bangumi 后查看追番列表"
              description="在设置中填入 Bangumi Access Token 即可同步收藏与观看进度。"
              icon={<UserRound size={24} aria-hidden />}
              action={
                <Button variant="primary" onPress={() => navigate('/settings')}>
                  前往设置
                </Button>
              }
            />
          ) : (
            <Card className="gap-5 p-4 md:p-5">
              <div className="flex flex-wrap items-center gap-2">
                {COLLECTION_FILTERS.map((item) => (
                  <Button
                    key={String(item.value)}
                    size="sm"
                    variant={filter === item.value ? 'primary' : 'tertiary'}
                    onPress={() => setFilter(item.value)}
                  >
                    {item.label}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  onPress={() => setColNonce((n) => n + 1)}
                >
                  <RefreshCw size={14} aria-hidden />
                  刷新
                </Button>
              </div>

              {colLoading ? (
                <CardSkeleton count={12} />
              ) : colError ? (
                <ErrorState message={colError} onRetry={() => setColNonce((n) => n + 1)} />
              ) : collections.length === 0 ? (
                <EmptyState
                  title="这里还没有番剧"
                  description="换一个分类看看，或者在番剧详情页加入收藏。"
                  icon={<ListVideo size={24} aria-hidden />}
                />
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {collections.map((item) =>
                    item.subject ? (
                      <AnimeCard
                        key={item.subject_id}
                        subject={item.subject}
                        progress={{
                          current: item.ep_status ?? 0,
                          total: subjectTotalEpisodes(item.subject),
                        }}
                      />
                    ) : null,
                  )}
                </div>
              )}
            </Card>
          )}
        </Tabs.Panel>
      </Tabs>
    </div>
  );
};
