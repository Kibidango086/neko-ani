import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, ListVideo, RefreshCw, Search, UserRound } from 'lucide-react';
import { useSettings } from '@/core/settings';
import { getCalendar, getMe, getUserCollections } from '@/data/bangumi/repository';
import { isAbortError, toErrorMessage } from '@/shared/errors';
import { subjectTotalEpisodes, todayWeekdayId, WEEKDAYS } from '@/shared/bangumi';
import type { BangumiCalendarDay, BangumiCollection, CollectionType } from '@/shared/types';
import { AnimeCard } from '@/components/AnimeCard';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/States';
import { Button } from '@/components/ui/button';
import { DirectionAwareTabs } from '@/components/ui/direction-aware-tabs';
import { TextAnimate } from '@/components/ui/text-animate';
import { gridItemVariants, gridVariants } from '@/lib/motion';
import { cn } from '@/lib/utils';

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

  const calendarPanel = (
    <section className="space-y-4" aria-label="放送日历">
      <div className="flex gap-1 overflow-x-auto pb-1">
        {WEEKDAYS.map((day) => {
          const active = day.id === selectedDay;
          return (
            <button
              key={day.id}
              type="button"
              aria-pressed={active}
              aria-current={day.id === today ? 'date' : undefined}
              onClick={() => setSelectedDay(day.id)}
              className={cn(
                'relative shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {active && (
                <motion.span
                  layoutId="weekday-active"
                  className="absolute inset-0 rounded-md bg-secondary"
                  transition={{ type: 'spring', bounce: 0.1, duration: 0.3 }}
                />
              )}
              <span className="relative z-10">
                {day.label}
                <span className="ml-1.5 text-xs text-muted-foreground">{countByDay.get(day.id) ?? 0}</span>
                {day.id === today && <span className="ml-1.5 text-xs text-muted-foreground">今天</span>}
              </span>
            </button>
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
          icon={<CalendarDays className="size-6" />}
        />
      ) : (
        <motion.div
          key={selectedDay}
          variants={gridVariants}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
        >
          {dayItems.map((subject) => (
            <motion.div key={subject.id} variants={gridItemVariants}>
              <AnimeCard subject={subject} />
            </motion.div>
          ))}
        </motion.div>
      )}
    </section>
  );

  const collectionPanel = !token ? (
    <EmptyState
      title="登录 Bangumi 后查看追番列表"
      description="在设置中填入 Bangumi Access Token 即可同步收藏与观看进度。"
      icon={<UserRound className="size-6" />}
      action={<Button onClick={() => navigate('/settings')}>前往设置</Button>}
    />
  ) : (
    <section className="space-y-4" aria-label="我的追番">
      <div className="flex flex-wrap items-center gap-1">
        {COLLECTION_FILTERS.map((item) => {
          const active = filter === item.value;
          return (
            <button
              key={String(item.value)}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.value)}
              className={cn(
                'relative rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {active && (
                <motion.span
                  layoutId="collection-filter-active"
                  className="absolute inset-0 rounded-md bg-secondary"
                  transition={{ type: 'spring', bounce: 0.1, duration: 0.3 }}
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => setColNonce((n) => n + 1)}
        >
          <RefreshCw aria-hidden />
          刷新
        </Button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {colLoading ? (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <CardSkeleton count={12} />
          </motion.div>
        ) : colError ? (
          <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <ErrorState message={colError} onRetry={() => setColNonce((n) => n + 1)} />
          </motion.div>
        ) : collections.length === 0 ? (
          <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <EmptyState
              title="这里还没有番剧"
              description="换一个分类看看，或者在番剧详情页加入收藏。"
              icon={<ListVideo className="size-6" />}
            />
          </motion.div>
        ) : (
          <motion.div
            key={`${filter}-${colNonce}`}
            variants={gridVariants}
            initial="hidden"
            animate="show"
            exit={{ opacity: 0 }}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
          >
            {collections.map((item) =>
              item.subject ? (
                <motion.div key={item.subject_id} variants={gridItemVariants}>
                  <AnimeCard
                    subject={item.subject}
                    progress={{
                      current: item.ep_status ?? 0,
                      total: subjectTotalEpisodes(item.subject),
                    }}
                  />
                </motion.div>
              ) : null,
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <TextAnimate
            as="h1"
            text="新番与追番"
            className="text-2xl font-semibold tracking-tight md:text-3xl"
          />
          <p className="mt-1.5 text-sm text-muted-foreground">
            按星期查看 Bangumi 放送表，或浏览你在看的番剧。
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate('/search')}>
          <Search aria-hidden />
          搜索番剧
        </Button>
      </header>

      <DirectionAwareTabs
        value={tab}
        onValueChange={(id) => setTab(id as HomeTab)}
        tabs={[
          {
            id: 'calendar',
            label: (
              <>
                <CalendarDays className="size-4" aria-hidden />
                放送日历
              </>
            ),
            content: calendarPanel,
          },
          {
            id: 'collection',
            label: (
              <>
                <ListVideo className="size-4" aria-hidden />
                我的追番
              </>
            ),
            content: collectionPanel,
          },
        ]}
      />
    </div>
  );
};
