/**
 * Adapted from Cult UI Copy Button (https://www.cult-ui.com/docs/components/copy-button)
 * MIT License.
 */
import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion, type MotionProps } from 'motion/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

async function legacyCopy(value: string): Promise<boolean> {
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export async function copyToClipboard(value: string): Promise<boolean> {
  if (!value || typeof navigator === 'undefined') return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      return legacyCopy(value);
    }
  }
  return legacyCopy(value);
}

export function CopyButton({
  value,
  className,
  variant = 'outline',
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'value'> & { value: string }) {
  const [copied, setCopied] = React.useState(false);
  const reduceMotion = useReducedMotion();

  React.useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const motionProps: MotionProps = reduceMotion
    ? { initial: false, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0 } }
    : {
        initial: { opacity: 0, scale: 0.6 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 0.6 },
        transition: { duration: 0.18, ease: 'easeOut' },
      };

  return (
    <Button
      type="button"
      size="icon"
      variant={variant}
      aria-label={copied ? '已复制' : '复制'}
      className={cn('relative overflow-hidden', className)}
      onClick={async () => {
        if (await copyToClipboard(value)) setCopied(true);
      }}
      {...props}
    >
      <span className="sr-only" aria-live="polite">
        {copied ? '已复制' : ''}
      </span>
      <span className="relative inline-flex size-4 items-center justify-center" aria-hidden>
        <AnimatePresence initial={false} mode="sync">
          {copied ? (
            <motion.span key="check" className="absolute inset-0 flex items-center justify-center" {...motionProps}>
              <Check className="size-4" />
            </motion.span>
          ) : (
            <motion.span key="copy" className="absolute inset-0 flex items-center justify-center" {...motionProps}>
              <Copy className="size-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </Button>
  );
}
