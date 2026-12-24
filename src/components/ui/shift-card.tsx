/**
 * Adapted from Cult UI Shift Card (https://www.cult-ui.com/docs/components/shift-card)
 * MIT License. Hover/focus reveal without springy scale; reduced-motion aware.
 */
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

interface ShiftCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  children: React.ReactNode;
  reveal?: React.ReactNode;
  revealHeight?: number;
  /** overlay: reveal 绝对定位在底部覆盖内容，不改变卡片高度 */
  overlay?: boolean;
  className?: string;
}

export const ShiftCard = React.forwardRef<HTMLDivElement, ShiftCardProps>(
  ({ children, reveal, revealHeight = 40, overlay = false, className, onMouseEnter, onMouseLeave, onFocus, onBlur, ...props }, ref) => {
    const reduceMotion = useReducedMotion();
    const [isHovered, setHovered] = React.useState(false);

    const handleMouseEnter = (event: React.MouseEvent<HTMLDivElement>) => {
      setHovered(true);
      onMouseEnter?.(event);
    };
    const handleMouseLeave = (event: React.MouseEvent<HTMLDivElement>) => {
      setHovered(false);
      onMouseLeave?.(event);
    };
    const handleFocus = (event: React.FocusEvent<HTMLDivElement>) => {
      setHovered(true);
      onFocus?.(event);
    };
    const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovered(false);
      onBlur?.(event);
    };

    const showReveal = isHovered;

    return (
      <div
        ref={ref}
        className={cn(
          'group relative overflow-hidden rounded-lg border border-border bg-card text-card-foreground transition-colors duration-200 hover:border-muted-foreground/35',
          className,
        )}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        {...props}
      >
        {children}
        {reveal && (
          <AnimatePresence initial={false}>
            {showReveal && (
              <motion.div
                key="shift-card-reveal"
                initial={
                  reduceMotion
                    ? false
                    : overlay
                      ? { y: '100%', opacity: 0 }
                      : { height: 0, opacity: 0 }
                }
                animate={overlay ? { y: 0, opacity: 1 } : { height: revealHeight, opacity: 1 }}
                exit={
                  reduceMotion
                    ? { opacity: 0 }
                    : overlay
                      ? { y: '100%', opacity: 0 }
                      : { height: 0, opacity: 0 }
                }
                transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                className={cn('overflow-hidden', overlay && 'absolute inset-x-0 bottom-0 z-10')}
              >
                {reveal}
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
    );
  },
);
ShiftCard.displayName = 'ShiftCard';
