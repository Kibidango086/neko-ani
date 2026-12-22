import React from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { Card, Chip } from '@heroui/react';
import type { BangumiSubject } from '@/shared/types';
import { subjectImage, subjectScore, subjectTitle } from '@/shared/bangumi';

interface AnimeCardProps {
  subject: BangumiSubject;
  /** 可选：追番进度 */
  progress?: { current: number; total: number };
}

export const AnimeCard: React.FC<AnimeCardProps> = ({ subject, progress }) => {
  const title = subjectTitle(subject);
  const image = subjectImage(subject, 'large');
  const score = subjectScore(subject);

  return (
    <Link to={`/subject/${subject.id}`} className="group block">
      <Card className="relative aspect-[2/3] overflow-hidden rounded-3xl p-0 transition duration-300 ease-out group-hover:-translate-y-1 group-hover:shadow-xl">
        {image ? (
          <img
            src={image}
            alt={title}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:opacity-90"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-surface-secondary text-4xl font-bold text-muted">
            {title.slice(0, 1)}
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-3 pt-12">
          <h3 className="line-clamp-2 text-sm font-bold text-white transition-colors group-hover:text-accent">
            {title}
          </h3>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
            {score != null ? (
              <Chip size="sm" color="warning" variant="soft" className="gap-1">
                <Star size={11} fill="currentColor" aria-hidden />
                <Chip.Label>{score.toFixed(1)}</Chip.Label>
              </Chip>
            ) : (
              <span className="text-white/50">暂无评分</span>
            )}
            {progress && progress.total > 0 && (
              <span className="truncate text-[11px] text-white/75">
                {Math.min(progress.current, progress.total)}/{progress.total} 集
              </span>
            )}
          </div>
          {progress && progress.total > 0 && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, (progress.current / progress.total) * 100)}%` }}
              />
            </div>
          )}
        </div>
      </Card>
    </Link>
  );
};
