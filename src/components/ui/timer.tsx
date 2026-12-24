/**
 * Adapted from Cult UI Timer (https://www.cult-ui.com/docs/components/timer)
 * MIT License. Elapsed timer with Material You styling.
 */
import * as React from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';

export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function useElapsedTimer(running: boolean, resetKey?: unknown) {
  const [seconds, setSeconds] = React.useState(0);

  React.useEffect(() => {
    setSeconds(0);
  }, [resetKey]);

  React.useEffect(() => {
    if (!running) return;
    const startedAt = Date.now() - seconds * 1000;
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, resetKey]);

  return { seconds, formatted: formatElapsed(seconds) };
}

export function Timer({
  running,
  resetKey,
  className,
}: {
  running: boolean;
  resetKey?: unknown;
  className?: string;
}) {
  const { formatted } = useElapsedTimer(running, resetKey);
  return (
    <div
      role="timer"
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container px-2 text-xs font-medium tabular-nums text-foreground',
        className,
      )}
    >
      <Clock className={cn('size-3.5 text-muted-foreground', running && 'animate-spin')} aria-hidden />
      <span className="font-mono tracking-tight">{formatted}</span>
    </div>
  );
}
