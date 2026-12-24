import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';

export const LoadingState: React.FC<{ label?: string; className?: string }> = ({
  label = '加载中...',
  className,
}) => (
  <div className={cn('flex flex-col items-center justify-center gap-3 py-16 text-muted-foreground', className)}>
    <Spinner className="size-6" />
    <p className="text-sm">{label}</p>
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}> = ({ message, onRetry, retryLabel = '重试', className }) => (
  <div
    role="alert"
    className={cn(
      'flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4',
      className,
    )}
  >
    <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
    <p className="min-w-0 flex-1 text-sm text-muted-foreground">{message}</p>
    {onRetry && (
      <Button size="sm" variant="outline" onClick={onRetry}>
        {retryLabel}
      </Button>
    )}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, description, icon, action, className }) => (
  <div className={cn('flex flex-col items-center justify-center gap-2 py-14 text-center', className)}>
    <div className="text-muted-foreground" aria-hidden>
      {icon ?? <Inbox className="size-6" />}
    </div>
    <h3 className="text-base font-medium">{title}</h3>
    {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const CardSkeleton: React.FC<{ count?: number }> = ({ count = 8 }) => (
  <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="space-y-2.5">
        <Skeleton className="aspect-video w-full rounded-xl" />
        <Skeleton className="h-4 w-4/5 rounded-md" />
        <Skeleton className="h-3 w-2/5 rounded-md" />
      </div>
    ))}
  </div>
);
