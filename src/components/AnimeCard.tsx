import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Star } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { ShiftCard } from '@/components/ui/shift-card';
import type { BangumiSubject } from '@/shared/types';
import { subjectImage, subjectScore, subjectTitle } from '@/shared/bangumi';

interface AnimeCardProps {
  subject: BangumiSubject;
  progress?: { current: number; total: number };
}

export const AnimeCard: React.FC<AnimeCardProps> = ({ subject, progress }) => {
  const title = subjectTitle(subject);
  const image = subjectImage(subject, 'large');
  const score = subjectScore(subject);
  const percent =
    progress && progress.total > 0
      ? Math.min(100, (progress.current / progress.total) * 100)
      : 0;

  return (
    <Link
      to={`/subject/${subject.id}`}
      className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <ShiftCard
        overlay
        revealHeight={36}
        reveal={
          <div className="flex h-9 items-center justify-between bg-background/95 px-2.5 text-xs text-muted-foreground">
            <span>查看详情</span>
            <ArrowUpRight className="size-3.5" aria-hidden />
          </div>
        }
      >
        <div className="relative aspect-[2/3] overflow-hidden bg-secondary">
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
        </div>

        <div className="space-y-1.5 p-2.5">
          <h3 className="line-clamp-2 text-sm font-medium leading-snug">{title}</h3>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            {score != null ? (
              <span className="inline-flex items-center gap-1">
                <Star className="size-3 text-primary" fill="currentColor" aria-hidden />
                {score.toFixed(1)}
              </span>
            ) : (
              <span>暂无评分</span>
            )}
            {progress && progress.total > 0 && (
              <span className="truncate">
                {Math.min(progress.current, progress.total)}/{progress.total} 集
              </span>
            )}
          </div>
          {progress && progress.total > 0 && (
            <Progress value={percent} className="h-1" aria-label="观看进度" />
          )}
        </div>
      </ShiftCard>
    </Link>
  );
};
