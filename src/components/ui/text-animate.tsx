/**
 * Adapted from Cult UI Text Animate (https://www.cult-ui.com/docs/components/text-animate)
 * MIT License. Word-level stagger with reduced-motion fallback.
 */
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';

interface TextAnimateProps {
  text: string;
  className?: string;
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
  delay?: number;
}

export function TextAnimate({ text, className, as = 'h1', delay = 0 }: TextAnimateProps) {
  const reduceMotion = useReducedMotion();
  const Tag = as;

  if (reduceMotion) {
    return <Tag className={className}>{text}</Tag>;
  }

  const words = text.split(' ');
  const MotionTag = motion[as] as typeof motion.h1;

  return (
    <MotionTag
      className={cn('inline-block', className)}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: 0.035, delayChildren: delay } },
      }}
    >
      {words.map((word, index) => (
        <motion.span
          key={`${word}-${index}`}
          className="inline-block"
          variants={{
            hidden: { opacity: 0, y: 8 },
            visible: { opacity: 1, y: 0, transition: { duration: 0.32, ease: 'easeOut' } },
          }}
        >
          {word}
          {index < words.length - 1 ? '\u00A0' : ''}
        </motion.span>
      ))}
    </MotionTag>
  );
}
