/**
 * Adapted from Cult UI Rolling Number (https://www.cult-ui.com/docs/components/rolling-number)
 * MIT License. Respects prefers-reduced-motion.
 */
import { useEffect } from 'react';
import { motion, useReducedMotion, useSpring, useTransform, type MotionValue } from 'motion/react';
import { cn } from '@/lib/utils';

interface RollingNumberProps {
  value: number;
  className?: string;
  mass?: number;
  stiffness?: number;
  damping?: number;
  precision?: number;
  format?: (value: number) => string;
}

export function RollingNumber({
  value,
  className,
  mass = 0.6,
  stiffness = 120,
  damping = 20,
  precision = 0,
  format = (num) => num.toLocaleString(),
}: RollingNumberProps) {
  const reduceMotion = useReducedMotion();
  const spring = useSpring(value, { mass, stiffness, damping });
  const display: MotionValue<string> = useTransform(spring, (current) =>
    format(parseFloat(current.toFixed(precision))),
  );

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  if (reduceMotion) {
    return <span className={className}>{format(value)}</span>;
  }

  return <motion.span className={cn('tabular-nums', className)}>{display}</motion.span>;
}
