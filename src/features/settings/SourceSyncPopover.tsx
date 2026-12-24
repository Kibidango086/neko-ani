import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CloudDownload, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  usePopover,
} from '@/components/ui/popover';
import { Spinner } from '@/components/ui/spinner';
import {
  ANIMEKO_SYNC_URL,
  KAZUMI_INDEX_URL,
  applySyncChoices,
  fetchRemoteSources,
  partitionIncoming,
  type AppliedSync,
  type RemoteSourcesResult,
  type SyncChoice,
} from '@/data/sources/sync';
import { serializeSourceSubscription } from '@/shared/source-schema';
import { toErrorMessage } from '@/shared/errors';
import type { MediaSource } from '@/shared/types';
import { cn } from '@/lib/utils';

interface SourceSyncPopoverProps {
  existingSources: MediaSource[];
  onMerged: (json: string) => void;
  onMessage: (type: 'success' | 'error', text: string) => void;
}

const choiceButton = (active: boolean) =>
  cn(
    'rounded-md px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
    active
      ? 'bg-secondary text-secondary-foreground'
      : 'text-muted-foreground hover:bg-surface-container-highest hover:text-foreground',
  );

const SyncPanel: React.FC<SourceSyncPopoverProps> = ({ existingSources, onMerged, onMessage }) => {
  const { closePopover } = usePopover();
  const [authorized, setAuthorized] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [running, setRunning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remote, setRemote] = useState<RemoteSourcesResult | null>(null);
  const [choices, setChoices] = useState<Record<string, SyncChoice>>({});
  const [applied, setApplied] = useState<AppliedSync | null>(null);

  const partition = useMemo(
    () => (remote ? partitionIncoming(existingSources, remote.incoming) : null),
    [existingSources, remote],
  );

  const fetchRemote = async () => {
    if (!authorized || running) return;
    setRunning(true);
    setError(null);
    setRemote(null);
    setApplied(null);
    try {
      const result = await fetchRemoteSources({ animekoUrl: customUrl.trim() || undefined });
      setRemote(result);
      const nextChoices: Record<string, SyncChoice> = {};
      for (const conflict of partitionIncoming(existingSources, result.incoming).conflicts) {
        nextChoices[conflict.name] = 'keep';
      }
      setChoices(nextChoices);

      const part = partitionIncoming(existingSources, result.incoming);
      if (part.conflicts.length === 0) {
        // 没有同名冲突时直接并入新增项
        const merged = applySyncChoices(existingSources, part.additions, part.conflicts, nextChoices);
        setApplied(merged);
        onMerged(serializeSourceSubscription(merged.merged));
        if (merged.added > 0) {
          onMessage('success', `同步完成：新增 ${merged.added} 个片源`);
        } else if (result.errors.length > 0) {
          onMessage('error', '同步失败：没有获取到可用片源');
        } else {
          onMessage('success', '没有新片源');
        }
      }
    } catch (err) {
      setError(toErrorMessage(err, '同步失败'));
    } finally {
      setRunning(false);
    }
  };

  const applyConflicts = () => {
    if (!partition || applying) return;
    setApplying(true);
    try {
      const merged = applySyncChoices(
        existingSources,
        partition.additions,
        partition.conflicts,
        choices,
      );
      setApplied(merged);
      onMerged(serializeSourceSubscription(merged.merged));
      onMessage(
        'success',
        `已应用：覆盖 ${merged.overwritten} 个，保留 ${merged.kept} 个，新增 ${merged.added} 个`,
      );
    } finally {
      setApplying(false);
    }
  };

  const setAll = (choice: SyncChoice) => {
    if (!partition) return;
    const next: Record<string, SyncChoice> = {};
    for (const conflict of partition.conflicts) next[conflict.name] = choice;
    setChoices(next);
  };

  const pendingConflicts = partition?.conflicts ?? [];
  const needResolve = pendingConflicts.length > 0 && !applied;

  return (
    <div className="space-y-3 pr-6">
      <div>
        <h3 className="text-sm font-semibold">从 Animeko / Kazumi 同步片源</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          拉取最新公开订阅并并入当前配置。遇到同名片源时会逐个询问保留现有还是使用远端。
        </p>
      </div>

      <ul className="space-y-1 text-xs text-muted-foreground">
        <li>
          Animeko 订阅：{' '}
          <a
            href={ANIMEKO_SYNC_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            sub.creamycake.org/v1/css1.json <ExternalLink className="size-3" aria-hidden />
          </a>
        </li>
        <li>
          Kazumi 规则：{' '}
          <a
            href={KAZUMI_INDEX_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            Predidit/KazumiRules <ExternalLink className="size-3" aria-hidden />
          </a>
        </li>
      </ul>

      <div className="space-y-1.5">
        <Label htmlFor="sync-animeko-url" className="text-xs">
          Animeko 订阅地址（可选）
        </Label>
        <Input
          id="sync-animeko-url"
          value={customUrl}
          onChange={(event) => setCustomUrl(event.target.value)}
          placeholder={ANIMEKO_SYNC_URL}
          className="h-8 text-xs"
          disabled={running || !!remote}
        />
      </div>

      <label className="flex cursor-pointer items-start gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={authorized}
          onChange={(event) => setAuthorized(event.target.checked)}
          disabled={running || !!remote}
          className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
        />
        <span>我授权 Neko-Ani 从上述公开地址拉取片源配置并合并到本地设置。</span>
      </label>

      {error && (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      {remote && !applied && remote.errors.length > 0 && (
        <ul className="space-y-0.5 text-xs text-destructive">
          {remote.errors.slice(0, 4).map((item, index) => (
            <li key={index}>· {item}</li>
          ))}
        </ul>
      )}

      {needResolve && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              发现 <span className="text-foreground">{pendingConflicts.length}</span> 个同名片源
            </span>
            <span className="flex items-center gap-1">
              <button type="button" className={choiceButton(false)} onClick={() => setAll('keep')}>
                全部保留
              </button>
              <button
                type="button"
                className={choiceButton(false)}
                onClick={() => setAll('overwrite')}
              >
                全部覆盖
              </button>
            </span>
          </div>

          <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {pendingConflicts.map((conflict) => {
              const current = choices[conflict.name] ?? 'keep';
              return (
                <li
                  key={conflict.name}
                  className="rounded-lg border border-outline-variant bg-surface-container p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-medium">{conflict.name}</span>
                    <span className="flex shrink-0 items-center gap-1 rounded-md border border-outline-variant p-0.5">
                      <button
                        type="button"
                        aria-pressed={current === 'keep'}
                        className={choiceButton(current === 'keep')}
                        onClick={() =>
                          setChoices((prev) => ({ ...prev, [conflict.name]: 'keep' }))
                        }
                      >
                        保留现有
                      </button>
                      <button
                        type="button"
                        aria-pressed={current === 'overwrite'}
                        className={choiceButton(current === 'overwrite')}
                        onClick={() =>
                          setChoices((prev) => ({ ...prev, [conflict.name]: 'overwrite' }))
                        }
                      >
                        使用远端
                      </button>
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    现有 T{conflict.existing.arguments.tier ?? 100} · 远端 T
                    {conflict.incoming.arguments.tier ?? 100}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {applied && (
        <div className="space-y-1 rounded-lg border border-outline-variant bg-surface-container p-2.5 text-xs">
          <p className="flex items-center gap-1.5 text-primary">
            <CheckCircle2 className="size-3.5" aria-hidden />
            新增 {applied.added} 个 · 保留 {applied.kept} 个 · 覆盖 {applied.overwritten} 个
          </p>
          {remote && (
            <p className="text-muted-foreground">
              Animeko {remote.animekoCount} 个 · Kazumi {remote.kazumiCount} 个
              {remote.kazumiSkipped > 0
                ? `（跳过 ${remote.kazumiSkipped} 个 API 模式规则）`
                : ''}
            </p>
          )}
          {remote && remote.warnings.length > 0 && (
            <ul className="space-y-0.5 text-muted-foreground">
              {remote.warnings.slice(0, 4).map((warning, index) => (
                <li key={index}>· {warning}</li>
              ))}
            </ul>
          )}
          <p className="pt-1 text-muted-foreground">合并结果已写入编辑器，点击“保存设置”生效。</p>
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={closePopover}>
          {applied ? '关闭' : '取消'}
        </Button>
        {!remote ? (
          <Button size="sm" disabled={!authorized || running} onClick={() => void fetchRemote()}>
            {running ? <Spinner className="size-3.5" /> : <CloudDownload aria-hidden />}
            {running ? '拉取中...' : '授权并拉取'}
          </Button>
        ) : needResolve ? (
          <Button size="sm" disabled={applying} onClick={applyConflicts}>
            {applying && <Spinner className="size-3.5" />}
            应用合并
          </Button>
        ) : null}
      </div>
    </div>
  );
};

export const SourceSyncPopover: React.FC<SourceSyncPopoverProps> = (props) => (
  <PopoverRoot>
    <PopoverTrigger>
      <CloudDownload aria-hidden />
      从 Animeko / Kazumi 同步
    </PopoverTrigger>
    <PopoverContent>
      <SyncPanel {...props} />
    </PopoverContent>
  </PopoverRoot>
);
