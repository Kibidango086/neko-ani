/**
 * 播放器上的 Cult UI DynamicIsland 封装：可手动收起、空闲自动收起、悬停展开。
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DynamicContainer,
  DynamicIsland,
  DynamicIslandProvider,
  useDynamicIslandSize,
} from './dynamic-island';

export interface PlayerIslandProps {
  id: string;
  compactLabel: string;
  title: string;
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
  autoCollapseMs?: number;
}

function IslandInner({
  id,
  compactLabel,
  title,
  meta,
  actionLabel,
  onAction,
  autoCollapseMs = 12000,
  onCollapse,
}: PlayerIslandProps & { onCollapse: () => void }) {
  const { state, setSize } = useDynamicIslandSize();
  const expanded = state.size !== 'compact';
  const hoveredRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const scheduleCollapse = () => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      if (!hoveredRef.current) onCollapse();
    }, autoCollapseMs);
  };

  useEffect(() => {
    scheduleCollapse();
    return clearTimer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, autoCollapseMs]);

  return (
    <div
      role="status"
      onMouseEnter={() => {
        hoveredRef.current = true;
        clearTimer();
        setSize('compactLong');
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
        setSize('compact');
        scheduleCollapse();
      }}
      onClick={() => setSize(expanded ? 'compact' : 'compactLong')}
    >
      <DynamicIsland id={id}>
        <DynamicContainer className="flex size-full items-center justify-between gap-2 px-3 text-white">
          <span className="flex min-w-0 items-center gap-2">
            <Play className="size-3.5 shrink-0 fill-current text-primary" aria-hidden />
            <span className="truncate text-xs font-medium">{expanded ? title : compactLabel}</span>
          </span>
          {expanded && (
            <span className="flex shrink-0 items-center gap-1.5">
              {meta && (
                <span className="hidden max-w-28 truncate text-xs text-white/70 sm:inline">
                  {meta}
                </span>
              )}
              {actionLabel && onAction && (
                <button
                  type="button"
                  className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground"
                  onClick={(event) => {
                    event.stopPropagation();
                    onAction();
                  }}
                >
                  {actionLabel}
                </button>
              )}
              <button
                type="button"
                aria-label="收起播放信息"
                className="rounded-md p-1 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                onClick={(event) => {
                  event.stopPropagation();
                  onCollapse();
                }}
              >
                <ChevronUp className="size-3.5" aria-hidden />
              </button>
            </span>
          )}
        </DynamicContainer>
      </DynamicIsland>
    </div>
  );
}

export function PlayerIsland(props: PlayerIslandProps) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(false);
  }, [props.title]);

  if (collapsed) {
    return (
      <Button
        size="icon-sm"
        variant="secondary"
        className="rounded-full"
        aria-label="展开播放信息"
        onClick={() => setCollapsed(false)}
      >
        <ChevronDown aria-hidden />
      </Button>
    );
  }

  return (
    <DynamicIslandProvider initialSize="compact">
      <IslandInner {...props} onCollapse={() => setCollapsed(true)} />
    </DynamicIslandProvider>
  );
}
