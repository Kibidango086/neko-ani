import React, { useState } from 'react';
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
  syncAllSources,
  type SyncResult,
} from '@/data/sources/sync';
import { serializeSourceSubscription } from '@/shared/source-schema';
import { toErrorMessage } from '@/shared/errors';
import type { MediaSource } from '@/shared/types';

interface SourceSyncPopoverProps {
  existingSources: MediaSource[];
  onMerged: (json: string, result: SyncResult) => void;
  onMessage: (type: 'success' | 'error', text: string) => void;
}

const SyncPanel: React.FC<SourceSyncPopoverProps> = ({ existingSources, onMerged, onMessage }) => {
  const { closePopover } = usePopover();
  const [authorized, setAuthorized] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);

  const run = async () => {
    if (!authorized || running) return;
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await syncAllSources(existingSources, {
        animekoUrl: customUrl.trim() || undefined,
      });
      setResult(res);
      onMerged(serializeSourceSubscription(res.merged), res);
      if (res.added.length > 0) {
        onMessage('success', `同步完成：新增 ${res.added.length} 个片源，保留同名 ${res.kept} 个`);
      } else if (res.errors.length > 0) {
        onMessage('error', '同步失败：没有获取到可用片源');
      } else {
        onMessage('success', `没有新片源，保留同名 ${res.kept} 个`);
      }
    } catch (err) {
      setError(toErrorMessage(err, '同步失败'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-3 pr-6">
      <div>
        <h3 className="text-sm font-semibold">从 Animeko / Kazumi 同步片源</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          拉取最新公开订阅并并入当前配置；同名片源保留你现有的配置，不会被覆盖。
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
        />
      </div>

      <label className="flex cursor-pointer items-start gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={authorized}
          onChange={(event) => setAuthorized(event.target.checked)}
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

      {result && (
        <div className="space-y-1 rounded-lg border border-outline-variant bg-surface-container p-2.5 text-xs">
          <p className="flex items-center gap-1.5 text-primary">
            <CheckCircle2 className="size-3.5" aria-hidden />
            新增 {result.added.length} 个 · 保留同名 {result.kept} 个
          </p>
          <p className="text-muted-foreground">
            Animeko {result.animekoCount} 个 · Kazumi {result.kazumiCount} 个
            {result.kazumiSkipped > 0 ? `（跳过 ${result.kazumiSkipped} 个 API 模式规则）` : ''}
          </p>
          {result.warnings.length > 0 && (
            <ul className="space-y-0.5 text-muted-foreground">
              {result.warnings.slice(0, 4).map((warning, index) => (
                <li key={index}>· {warning}</li>
              ))}
            </ul>
          )}
          {result.errors.length > 0 && (
            <ul className="space-y-0.5 text-destructive">
              {result.errors.slice(0, 4).map((item, index) => (
                <li key={index}>· {item}</li>
              ))}
            </ul>
          )}
          <p className="pt-1 text-muted-foreground">合并结果已写入编辑器，点击“保存设置”生效。</p>
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={closePopover}>
          取消
        </Button>
        <Button size="sm" disabled={!authorized || running} onClick={() => void run()}>
          {running ? <Spinner className="size-3.5" /> : <CloudDownload aria-hidden />}
          {running ? '同步中...' : '授权并同步'}
        </Button>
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
