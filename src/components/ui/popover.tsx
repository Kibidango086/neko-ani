/**
 * Adapted from Cult UI Popover (https://www.cult-ui.com/docs/components/popover)
 * MIT License. Morphing trigger → panel, Material You tokens, reduced-motion aware.
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface PopoverContextValue {
  isOpen: boolean;
  openPopover: () => void;
  closePopover: () => void;
  uniqueId: string;
}

const PopoverContext = createContext<PopoverContextValue | null>(null);

export function usePopover(): PopoverContextValue {
  const ctx = useContext(PopoverContext);
  if (!ctx) throw new Error('usePopover 必须在 PopoverRoot 内使用');
  return ctx;
}

export function PopoverRoot({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const uniqueId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  const value = React.useMemo(
    () => ({
      isOpen,
      uniqueId,
      openPopover: () => setIsOpen(true),
      closePopover: () => setIsOpen(false),
    }),
    [isOpen, uniqueId],
  );

  return (
    <PopoverContext.Provider value={value}>
      <MotionConfig
        transition={reduceMotion ? { duration: 0 } : { type: 'spring', bounce: 0.05, duration: 0.3 }}
      >
        <div className={cn('relative isolate inline-block', className)}>{children}</div>
      </MotionConfig>
    </PopoverContext.Provider>
  );
}

export function PopoverTrigger({
  children,
  className,
  variant = 'outline',
  size = 'sm',
}: {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'default' | 'sm' | 'lg';
}) {
  const { openPopover, uniqueId, isOpen } = usePopover();
  return (
    <motion.button
      type="button"
      layoutId={`popover-${uniqueId}`}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      onClick={openPopover}
      className={cn(buttonVariants({ variant, size }), className)}
    >
      <motion.span layoutId={`popover-label-${uniqueId}`} className="inline-flex items-center gap-2">
        {children}
      </motion.span>
    </motion.button>
  );
}

export function PopoverContent({
  children,
  className,
  align = 'end',
}: {
  children: React.ReactNode;
  className?: string;
  align?: 'start' | 'end' | 'center';
}) {
  const { isOpen, closePopover, uniqueId } = usePopover();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) closePopover();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePopover();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, closePopover]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={ref}
          role="dialog"
          layoutId={`popover-${uniqueId}`}
          className={cn(
            'absolute top-0 z-50 w-[360px] max-w-[calc(100vw-2rem)] rounded-xl border border-outline-variant bg-surface-container-high p-4 text-popover-foreground shadow-lg',
            align === 'end' ? 'right-0' : align === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-0',
            className,
          )}
        >
          <button
            type="button"
            aria-label="关闭"
            onClick={closePopover}
            className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-container-highest hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <X className="size-4" aria-hidden />
          </button>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
