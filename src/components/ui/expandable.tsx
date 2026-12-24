/**
 * Adapted from Cult UI Expandable (https://www.cult-ui.com/docs/components/expandable)
 * MIT License. Height-measured expansion with reduced-motion support.
 */
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import useMeasure from 'react-use-measure';
import { cn } from '@/lib/utils';

interface ExpandableContextValue {
  isExpanded: boolean;
  toggleExpand: () => void;
  transitionDuration: number;
}

const ExpandableContext = React.createContext<ExpandableContextValue>({
  isExpanded: false,
  toggleExpand: () => {},
  transitionDuration: 0.28,
});

interface ExpandableProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  expanded?: boolean;
  onToggle?: () => void;
  transitionDuration?: number;
}

export function Expandable({
  children,
  expanded,
  onToggle,
  transitionDuration = 0.28,
  className,
  ...props
}: ExpandableProps) {
  const [internal, setInternal] = React.useState(false);
  const isExpanded = expanded ?? internal;
  const toggleExpand = onToggle ?? (() => setInternal((prev) => !prev));

  const value = React.useMemo(
    () => ({ isExpanded, toggleExpand, transitionDuration }),
    [isExpanded, toggleExpand, transitionDuration],
  );

  return (
    <ExpandableContext.Provider value={value}>
      <div className={className} {...props}>
        {children}
      </div>
    </ExpandableContext.Provider>
  );
}

export function useExpandable() {
  return React.useContext(ExpandableContext);
}

interface ExpandableContentProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart' | 'onAnimationEnd' | 'onAnimationIteration'
  > {
  children: React.ReactNode;
  keepMounted?: boolean;
}

export const ExpandableContent = React.forwardRef<HTMLDivElement, ExpandableContentProps>(
  ({ children, className, keepMounted = false, ...props }, ref) => {
    const { isExpanded, transitionDuration } = useExpandable();
    const reduceMotion = useReducedMotion();
    const [measureRef, { height: measuredHeight }] = useMeasure();

    const visible = isExpanded || keepMounted;

    return (
      <motion.div
        ref={ref}
        initial={false}
        animate={{ height: isExpanded ? measuredHeight : 0, opacity: isExpanded ? 1 : 0 }}
        transition={reduceMotion ? { duration: 0 } : { duration: transitionDuration, ease: [0.22, 1, 0.36, 1] }}
        style={{ overflow: 'hidden' }}
        className={cn(className)}
        {...props}
      >
        <AnimatePresence initial={false}>
          {visible && (
            <motion.div
              ref={measureRef}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              transition={reduceMotion ? { duration: 0 } : { duration: transitionDuration, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  },
);
ExpandableContent.displayName = 'ExpandableContent';
