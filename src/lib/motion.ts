import type { Variants } from 'motion/react';

export const gridVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.03 } },
};

export const gridItemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: 'easeOut' } },
};

export const listVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.025 } },
};

export const listItemVariants: Variants = {
  hidden: { opacity: 0, y: 4 },
  show: { opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } },
};
