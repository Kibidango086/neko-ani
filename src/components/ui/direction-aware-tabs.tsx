/**
 * Adapted from Cult UI Direction Aware Tabs (https://www.cult-ui.com/docs/components/direction-aware-tabs)
 * MIT License. Uses motion + react-use-measure; reduced-motion aware.
 */
import { useId, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import useMeasure from 'react-use-measure';
import { cn } from '@/lib/utils';

type Tab = {
  id: number | string;
  label: ReactNode;
  content: ReactNode;
};

interface DirectionAwareTabsProps {
  tabs: Tab[];
  className?: string;
  rounded?: string;
  roundedInner?: string;
  value?: number | string;
  onValueChange?: (id: number | string) => void;
  onChange?: () => void;
}

export function DirectionAwareTabs({
  tabs,
  className,
  rounded = 'rounded-lg',
  roundedInner = 'rounded-md',
  value,
  onValueChange,
  onChange,
}: DirectionAwareTabsProps) {
  const reduceMotion = useReducedMotion();
  const layoutId = useId();
  const [internalTab, setInternalTab] = useState(tabs[0]?.id ?? 0);
  const activeTab = value ?? internalTab;
  const [direction, setDirection] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [ref, bounds] = useMeasure();

  const content = useMemo(
    () => tabs.find((tab) => tab.id === activeTab)?.content ?? null,
    [activeTab, tabs],
  );

  const handleTabClick = (newTabId: number | string) => {
    if (newTabId !== activeTab && !isAnimating) {
      const currentIndex = tabs.findIndex((t) => t.id === activeTab);
      const nextIndex = tabs.findIndex((t) => t.id === newTabId);
      setDirection(nextIndex > currentIndex ? 1 : -1);
      setInternalTab(newTabId);
      onValueChange?.(newTabId);
      onChange?.();
    }
  };

  const offset = reduceMotion ? 0 : 24;
  const variants = {
    initial: (dir: number) => ({ x: offset * dir, opacity: 0 }),
    active: { x: 0, opacity: 1 },
    exit: (dir: number) => ({ x: -offset * dir, opacity: 0 }),
  };

  return (
    <div className={cn('flex w-full flex-col', className)}>
      <div
        role="tablist"
        className={cn(
          'flex w-fit max-w-full items-center gap-1 overflow-x-auto border border-border bg-secondary/40 p-1',
          rounded,
        )}
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabClick(tab.id)}
              className={cn(
                'relative flex shrink-0 items-center gap-2 px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                roundedInner,
              )}
            >
              {active && (
                <motion.span
                  layoutId={`direction-aware-tab-${layoutId}`}
                  className={cn('absolute inset-0 bg-background shadow-sm ring-1 ring-border', roundedInner)}
                  transition={
                    reduceMotion ? { duration: 0 } : { type: 'spring', bounce: 0.12, duration: 0.35 }
                  }
                />
              )}
              <span className="relative z-10 flex items-center gap-2">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <MotionConfig reducedMotion="user">
        <motion.div
          className="relative w-full overflow-hidden"
          initial={false}
          animate={{ height: bounds.height }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="pt-5" ref={ref}>
            <AnimatePresence
              custom={direction}
              mode="popLayout"
              initial={false}
              onExitComplete={() => setIsAnimating(false)}
            >
              <motion.div
                key={activeTab}
                role="tabpanel"
                variants={variants}
                initial="initial"
                animate="active"
                exit="exit"
                custom={direction}
                onAnimationStart={() => setIsAnimating(true)}
                onAnimationComplete={() => setIsAnimating(false)}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' }}
              >
                {content}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>
      </MotionConfig>
    </div>
  );
}
