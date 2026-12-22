import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Chip,
  Label,
  ListBox,
  ProgressBar,
  Select,
  Spinner,
} from '@heroui/react';
import { CheckCircle2, Minus, Plus, Star } from 'lucide-react';
import type { BangumiSubject, CollectionType } from '@/shared/types';
import { COLLECTION_TYPE_LABELS } from '@/shared/types';
import { subjectTotalEpisodes } from '@/shared/bangumi';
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
      <Card className="flex-row flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-medium">同步 Bangumi 追番进度</p>
          <p className="mt-0.5 text-xs text-muted">
            在设置中填入 Access Token 后即可记录看到第几集。
          </p>
        </div>
        <Button size="sm" variant="secondary" onPress={() => navigate('/settings')}>
          去设置
        </Button>
      </Card>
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

  const handleTypeChange = (value: React.Key | null) => {
    if (value == null) return;
    const type = Number(value) as CollectionType;
    if (!COLLECTION_TYPES.includes(type)) return;
    void runAction(() => watch.setType(type));
  };

  return (
    <Card className="gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {state.loading ? (
            <Spinner size="sm" color="accent" />
          ) : collection ? (
            <CheckCircle2 className="text-accent" size={18} aria-hidden />
          ) : (
            <Star className="text-muted" size={18} aria-hidden />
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
          className="w-32"
          placeholder="未收藏"
          value={collection?.type ?? null}
          onChange={handleTypeChange}
          isDisabled={busy || state.loading}
        >
          <Label className="sr-only">收藏状态</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {COLLECTION_TYPES.map((type) => (
                <ListBox.Item key={type} id={type} textValue={COLLECTION_TYPE_LABELS[type]}>
                  {COLLECTION_TYPE_LABELS[type]}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>

      {total > 0 && (
        <div className="space-y-2">
          <ProgressBar aria-label="观看进度" color="accent" value={percent} className="w-full">
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              看到第 {Math.min(current, total)} / {total} 集
            </span>
            {current >= total && total > 0 && (
              <Chip size="sm" color="success" variant="soft">
                已看完
              </Chip>
            )}
          </div>
        </div>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            isDisabled={busy || current <= 0}
            onPress={() => void runAction(() => watch.setProgress(current - 1))}
          >
            <Minus size={13} aria-hidden />
            1 集
          </Button>
          <Button
            size="sm"
            variant="primary"
            isDisabled={busy || current >= total}
            onPress={() => void runAction(() => watch.setProgress(current + 1))}
          >
            <Plus size={13} aria-hidden />
            1 集
          </Button>
          <Button
            size="sm"
            variant="tertiary"
            isDisabled={busy || current >= total}
            onPress={() => void runAction(() => watch.setProgress(total))}
          >
            标记完成
          </Button>
          {busy && <Spinner size="sm" color="accent" />}
        </div>
      )}

      {state.error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{state.error}</Alert.Description>
          </Alert.Content>
          <Button size="sm" variant="danger-soft" onPress={watch.reload}>
            重试
          </Button>
        </Alert>
      )}
    </Card>
  );
};
