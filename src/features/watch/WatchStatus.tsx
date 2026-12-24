import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Minus, Plus, Star } from 'lucide-react';
import type { BangumiSubject, CollectionType } from '@/shared/types';
import { COLLECTION_TYPE_LABELS } from '@/shared/types';
import { subjectTotalEpisodes } from '@/shared/bangumi';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { RollingNumber } from '@/components/ui/rolling-number';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import type { WatchController } from './useWatchStatus';

const COLLECTION_TYPES: CollectionType[] = [1, 2, 3, 4, 5];

interface WatchStatusProps {
  subject: BangumiSubject;
  watch: WatchController;
}

export const WatchStatus: React.FC<WatchStatusProps> = ({ subject, watch }) => {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const { state } = watch;

  if (!watch.hasToken) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
        <div>
          <p className="text-sm font-medium">同步 Bangumi 追番进度</p>
          <p className="mt-1 text-xs text-muted-foreground">
            在设置中填入 Access Token 后即可记录看到第几集。
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => navigate('/settings')}>
          去设置
        </Button>
      </div>
    );
  }

  const collection = state.collection;
  const current = collection?.ep_status ?? 0;
  const total = state.episodes.length || subjectTotalEpisodes(subject);
  const percent = total > 0 ? Math.min(100, (current / total) * 100) : 0;

  const runAction = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch {
      /* 错误已写入 state.error */
    } finally {
      setBusy(false);
    }
  };

  const handleTypeChange = (value: string) => {
    if (value === 'none') return;
    const type = Number(value) as CollectionType;
    if (!COLLECTION_TYPES.includes(type)) return;
    void runAction(() => watch.setType(type));
  };

  return (
    <section className="space-y-4 rounded-lg border border-border p-4" aria-label="Bangumi 追番进度">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {state.loading ? (
            <Spinner className="size-4 text-muted-foreground" />
          ) : collection ? (
            <CheckCircle2 className="size-4 text-primary" aria-hidden />
          ) : (
            <Star className="size-4 text-muted-foreground" aria-hidden />
          )}
          <span className="text-sm font-medium">
            {state.loading
              ? '读取追番进度...'
              : collection
                ? `Bangumi · ${COLLECTION_TYPE_LABELS[collection.type] ?? '已收藏'}`
                : '尚未收藏'}
          </span>
        </div>

        <Select
          value={collection ? String(collection.type) : 'none'}
          onValueChange={handleTypeChange}
          disabled={busy || state.loading}
        >
          <SelectTrigger className="h-8 w-28 text-xs" aria-label="收藏状态">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none" disabled>
              未收藏
            </SelectItem>
            {COLLECTION_TYPES.map((type) => (
              <SelectItem key={type} value={String(type)}>
                {COLLECTION_TYPE_LABELS[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {total > 0 && (
        <div className="space-y-2">
          <Progress value={percent} aria-label="观看进度" />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              看到第 <RollingNumber value={Math.min(current, total)} className="text-foreground" /> /{' '}
              {total} 集
            </span>
            {current >= total && total > 0 && <span className="text-primary">已看完</span>}
          </div>
        </div>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || current <= 0}
            onClick={() => void runAction(() => watch.setProgress(current - 1))}
          >
            <Minus aria-hidden />
            1 集
          </Button>
          <Button
            size="sm"
            disabled={busy || current >= total}
            onClick={() => void runAction(() => watch.setProgress(current + 1))}
          >
            <Plus aria-hidden />
            1 集
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || current >= total}
            onClick={() => void runAction(() => watch.setProgress(total))}
          >
            标记完成
          </Button>
          {busy && <Spinner className="size-4 text-muted-foreground" />}
        </div>
      )}

      {state.error && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
          <span>{state.error}</span>
          <Button size="sm" variant="ghost" onClick={watch.reload}>
            重试
          </Button>
        </div>
      )}
    </section>
  );
};
