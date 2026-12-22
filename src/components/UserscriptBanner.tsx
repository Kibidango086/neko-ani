import React from 'react';
import { Alert, Button } from '@heroui/react';
import { Download, RefreshCw } from 'lucide-react';
import { useUserscript } from '@/core/userscript';

export const UserscriptBanner: React.FC = () => {
  const { status, version, requiredVersion, check } = useUserscript();

  if (status === 'ready' || status === 'checking') return null;

  const outdated = status === 'outdated';

  const handleInstall = () => {
    window.open('/api/helper.user.js', '_blank');
    window.setTimeout(check, 2500);
  };

  return (
    <Alert
      role="alert"
      status={outdated ? 'warning' : 'danger'}
      className="sticky top-0 z-50 rounded-none border-x-0 border-t-0"
    >
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{outdated ? '油猴脚本需要更新' : '需要安装油猴脚本'}</Alert.Title>
        <Alert.Description>
          {outdated
            ? `当前版本 v${version ?? '未知'}，需要 v${requiredVersion} 或更高版本。`
            : `片源搜索与视频流播放依赖 Neko-Ani 油猴脚本（Tampermonkey）。当前要求 v${requiredVersion}+。`}
        </Alert.Description>
      </Alert.Content>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={outdated ? 'primary' : 'danger'} onPress={handleInstall}>
          <Download size={15} aria-hidden />
          {outdated ? '更新脚本' : '安装脚本'}
        </Button>
        <Button size="sm" variant="secondary" onPress={() => window.location.reload()}>
          <RefreshCw size={15} aria-hidden />
          刷新页面
        </Button>
        <Button size="sm" variant="ghost" onPress={check}>
          重新检测
        </Button>
      </div>
    </Alert>
  );
};
