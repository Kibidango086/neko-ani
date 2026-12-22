import React from 'react';
import { Alert, Button, Card, Skeleton, Spinner } from '@heroui/react';
import { AlertTriangle, Inbox } from 'lucide-react';

export const LoadingState: React.FC<{ label?: string; className?: string }> = ({
  label = '加载中...',
  className = '',
}) => (
  <div className={`flex flex-col items-center justify-center gap-3 py-16 text-muted ${className}`}>
    <Spinner size="lg" color="accent" />
    <p className="text-sm">{label}</p>
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}> = ({ message, onRetry, retryLabel = '重试', className = '' }) => (
  <Alert status="danger" className={className}>
    <Alert.Indicator>
      <AlertTriangle size={18} aria-hidden />
    </Alert.Indicator>
    <Alert.Content>
      <Alert.Title>出错了</Alert.Title>
      <Alert.Description>{message}</Alert.Description>
    </Alert.Content>
    {onRetry && (
      <Button size="sm" variant="danger" onPress={onRetry}>
        {retryLabel}
      </Button>
    )}
  </Alert>
);

export const EmptyState: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, description, icon, action, className = '' }) => (
  <Card className={`items-center gap-3 py-12 text-center ${className}`}>
    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-default text-muted">
      {icon ?? <Inbox size={24} aria-hidden />}
    </div>
    <Card.Header className="items-center gap-1.5">
      <Card.Title>{title}</Card.Title>
      {description && <Card.Description>{description}</Card.Description>}
    </Card.Header>
    {action && <Card.Footer className="justify-center">{action}</Card.Footer>}
  </Card>
);

export const CardSkeleton: React.FC<{ count?: number }> = ({ count = 12 }) => (
  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
    {Array.from({ length: count }, (_, i) => (
      <Skeleton key={i} className="aspect-[2/3] rounded-3xl" />
    ))}
  </div>
);
