import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUserscript } from '@/core/userscript';

export const UserscriptBanner: React.FC = () => {
  const { status, version, requiredVersion, check } = useUserscript();
  const reduceMotion = useReducedMotion();

  if (status === 'ready' || status === 'checking') return null;

  const outdated = status === 'outdated';

  const handleInstall = () => {
    window.open('/api/helper.user.js', '_blank');
    window.setTimeout(check, 2500);
  };

  return (
    <motion.div
      role="alert"
      initial={reduceMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="border-b border-border bg-secondary/40"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className={`mt-0.5 size-4 shrink-0 ${outdated ? 'text-primary' : 'text-destructive'}`}
            aria-hidden
          />
          <div>
            <p className="text-sm font-medium">{outdated ? '油猴脚本需要更新' : '需要安装油猴脚本'}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {outdated
                ? `当前版本 v${version ?? '未知'}，需要 v${requiredVersion} 或更高版本。`
                : `片源搜索与视频流播放依赖 Neko-Ani 油猴脚本（Tampermonkey）。当前要求 v${requiredVersion}+。`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={outdated ? 'outline' : 'default'} onClick={handleInstall}>
            <Download aria-hidden />
            {outdated ? '更新脚本' : '安装脚本'}
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            <RefreshCw aria-hidden />
            刷新页面
          </Button>
          <Button size="sm" variant="ghost" onClick={check}>
            重新检测
          </Button>
        </div>
      </div>
    </motion.div>
  );
};
