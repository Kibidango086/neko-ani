import React from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { ShiftCard } from '@/components/ui/shift-card';
import type { BangumiSubject } from '@/shared/types';
import { subjectDate, subjectImage, subjectScore, subjectTitle, subjectTotalEpisodes } from '@/shared/bangumi';

interface AnimeCardProps {
  subject: BangumiSubject;
  progress?: { current: number; total: number };
}

export const AnimeCard: React.FC<AnimeCardProps> = ({ subject, progress }) => {
  const title = subjectTitle(subject);
  const image = subjectImage(subject, 'large');
  const score = subjectScore(subject);
  const date = subjectDate(subject)?.slice(0, 4);
  const total = progress?.total || subjectTotalEpisodes(subject);
  const percent =
    progress && total > 0 ? Math.min(100, (progress.current / total) * 100) : 0;

  return (
    <Link
      to={`/subject/${subject.id}`}
      className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-container-high">
        <ShiftCard
          overlay
          revealHeight={32}
          className="size-full rounded-xl border-0 bg-transparent"
          reveal={
            <div className="flex h-8 items-center justify-center bg-black/80 text-xs text-white">
              查看详情
            </div>
          }
        >
          {image ? (
            <img
              src={image}
              alt={title}
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition-opacity duration-200 group-hover:opacity-90"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-3xl font-semibold text-muted-foreground">
              {title.slice(0, 1)}
            </div>
          )}
        </ShiftCard>

        {score != null && (
          <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-xs font-medium text-white">
            <Star className="size-3 text-primary" fill="currentColor" aria-hidden />
            {score.toFixed(1)}
          </span>
        )}

        {progress && total > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0">
            <Progress value={percent} className="h-1 rounded-none bg-white/25" aria-label="观看进度" />
          </div>
        )}
      </div>

      <div className="mt-2.5 space-y-1 px-0.5">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug">{title}</h3>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span>Bangumi</span>
          {date && <span>· {date}</span>}
          {total > 0 && <span>· {total} 集</span>}
          {progress && total > 0 && (
            <span>
              · 看到第 {Math.min(progress.current, total)} 集
            </span>
          )}
        </p>
      </div>
    </Link>
  );
};
