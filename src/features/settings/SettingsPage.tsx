import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Chip,
  Description,
  Input,
  Label,
  Spinner,
  Switch,
  TextArea,
} from '@heroui/react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useSettings } from '@/core/settings';
import { useUserscript } from '@/core/userscript';
import { DEFAULT_SOURCE_JSON } from '@/core/config';
import { persistentCache } from '@/shared/cache';
import { parseSourceSubscription } from '@/shared/source-schema';
import { mapLimitSettled } from '@/shared/async';
import { toErrorMessage } from '@/shared/errors';
import { clearRepositoryCaches } from '@/data/bangumi/repository';
import { clearSourceCaches, getEpisodes, searchSource } from '@/data/sources/service';

interface DiagItem {
  name: string;
  status: 'pending' | 'ok' | 'error';
  resultCount?: number;
  episodeCount?: number;
  sampleTitle?: string;
  error?: string;
}

function maskKey(key: string): string {
  if (key.length <= 8) return `${key.slice(0, 2)}***`;
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

const SettingsSection: React.FC<{
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, description, actions, children }) => (
  <Card className="gap-4 p-5">
    <Card.Header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <Card.Title>{title}</Card.Title>
        {description && <Card.Description>{description}</Card.Description>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </Card.Header>
    <Card.Content className="gap-4">{children}</Card.Content>
  </Card>
);

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings } = useSettings();
  const { status: userscriptStatus, version, requiredVersion, check } = useUserscript();

  const [localToken, setLocalToken] = useState(settings.bangumiToken);
  const [showToken, setShowToken] = useState(false);
  const [localKeys, setLocalKeys] = useState<string[]>(settings.browserlessKeys);
  const [newKey, setNewKey] = useState('');
  const [localSourcesJson, setLocalSourcesJson] = useState(settings.sourcesJson);
  const [localAutoSync, setLocalAutoSync] = useState(settings.autoSyncProgress);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cacheStats, setCacheStats] = useState(() => persistentCache.stats());
  const [diagKeyword, setDiagKeyword] = useState('');
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagItems, setDiagItems] = useState<DiagItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsed = useMemo(() => parseSourceSubscription(localSourcesJson), [localSourcesJson]);

  useEffect(() => {
    return () => {
      if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    };
  }, []);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    messageTimerRef.current = setTimeout(() => setMessage(null), 4000);
  };

  const addKey = () => {
    const key = newKey.trim();
    if (!key) return;
    if (localKeys.includes(key)) {
      showMessage('error', '该 Key 已存在');
      return;
    }
    setLocalKeys((prev) => [...prev, key]);
    setNewKey('');
  };

  const removeKey = (index: number) => {
    setLocalKeys((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    if (parsed.errors.length > 0) {
      showMessage('error', `片源配置有 ${parsed.errors.length} 个问题，请先修正`);
      return;
    }
    const sourcesChanged = localSourcesJson !== settings.sourcesJson;
    updateSettings({
      bangumiToken: localToken.trim(),
      browserlessKeys: localKeys,
      sourcesJson: localSourcesJson,
      autoSyncProgress: localAutoSync,
    });
    if (sourcesChanged) clearSourceCaches();
    showMessage('success', '设置已保存');
  };

  const handleFormatJson = () => {
    try {
      const obj = JSON.parse(localSourcesJson);
      setLocalSourcesJson(JSON.stringify(obj, null, 2));
    } catch (error) {
      showMessage('error', `JSON 格式化失败：${error instanceof Error ? error.message : '格式错误'}`);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setLocalSourcesJson(text);
      showMessage('success', `已导入 ${file.name}`);
    } catch {
      showMessage('error', '读取文件失败');
    }
  };

  const handleExportJson = () => {
    try {
      const parsedJson = JSON.parse(localSourcesJson);
      const blob = new Blob([JSON.stringify(parsedJson, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'neko-ani-sources.json';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      showMessage('error', '当前内容不是合法 JSON，无法导出');
    }
  };

  const handleClearSources = () => {
    if (!window.confirm('确定清空片源配置吗？')) return;
    setLocalSourcesJson(DEFAULT_SOURCE_JSON);
  };

  const handleClearCache = () => {
    clearRepositoryCaches();
    clearSourceCaches();
    persistentCache.clear();
    setCacheStats(persistentCache.stats());
    showMessage('success', '缓存已清除');
  };

  const handleDiagnose = async () => {
    const keyword = diagKeyword.trim();
    if (!keyword) {
      showMessage('error', '请输入用于测试的关键词');
      return;
    }
    if (parsed.sources.length === 0) {
      showMessage('error', '没有可测试的有效片源');
      return;
    }
    clearSourceCaches();
    setDiagRunning(true);
    setDiagItems(parsed.sources.map((source) => ({ name: source.arguments.name, status: 'pending' })));

    await mapLimitSettled(parsed.sources, 4, async (source) => {
      const name = source.arguments.name;
      try {
        const results = await searchSource(source, keyword);
        let episodeCount: number | undefined;
        if (results.length > 0) {
          try {
            episodeCount = (await getEpisodes(source, results[0].url)).length;
          } catch {
            episodeCount = undefined;
          }
        }
        setDiagItems((prev) =>
          prev.map((item) =>
            item.name === name
              ? {
                  name,
                  status: 'ok',
                  resultCount: results.length,
                  episodeCount,
                  sampleTitle: results[0]?.title,
                }
              : item,
          ),
        );
      } catch (error) {
        setDiagItems((prev) =>
          prev.map((item) =>
            item.name === name
              ? { name, status: 'error', error: toErrorMessage(error, '测试失败') }
              : item,
          ),
        );
      }
    });
    setDiagRunning(false);
  };

  const handleInstallUserscript = () => {
    window.open('/api/helper.user.js', '_blank');
    window.setTimeout(check, 2500);
  };

  const userscriptReady = userscriptStatus === 'ready';

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-6">
      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">Preferences</p>
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">设置</h1>
      </header>

      {/* 油猴脚本状态 */}
      <Alert status={userscriptReady ? 'success' : 'warning'}>
        <Alert.Indicator>
          {userscriptReady ? <ShieldCheck size={18} aria-hidden /> : <AlertTriangle size={18} aria-hidden />}
        </Alert.Indicator>
        <Alert.Content>
          <Alert.Title>{userscriptReady ? '油猴脚本已就绪' : '油猴脚本未就绪'}</Alert.Title>
          <Alert.Description>
            {userscriptReady
              ? `当前版本 v${version}，全部功能可用`
              : userscriptStatus === 'outdated'
                ? `当前 v${version ?? '未知'}，需要 v${requiredVersion}+`
                : `需要安装 v${requiredVersion}+（Tampermonkey）`}
          </Alert.Description>
        </Alert.Content>
        {!userscriptReady && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onPress={handleInstallUserscript}>
              安装 / 更新
            </Button>
            <Button size="sm" variant="secondary" onPress={check}>
              <RefreshCw size={12} aria-hidden />
              重新检测
            </Button>
          </div>
        )}
      </Alert>

      {/* Bangumi Token */}
      <SettingsSection
        title="Bangumi Access Token"
        description="用于同步收藏与观看进度，仅保存在本机浏览器。"
      >
        <div className="flex items-end gap-2">
          <Input
            type={showToken ? 'text' : 'password'}
            value={localToken}
            onChange={(event) => setLocalToken(event.target.value)}
            placeholder="粘贴你的 Access Token..."
            autoComplete="off"
            spellCheck={false}
            variant="secondary"
            className="flex-1"
            aria-label="Bangumi Access Token"
          />
          <Button
            isIconOnly
            variant="secondary"
            aria-label={showToken ? '隐藏 Token' : '显示 Token'}
            onPress={() => setShowToken((v) => !v)}
          >
            {showToken ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
          </Button>
        </div>
        <p className="text-xs text-muted">
          前往{' '}
          <a
            href="https://next.bgm.tv/demo/access-token"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline"
          >
            next.bgm.tv/demo/access-token <ExternalLink size={11} aria-hidden />
          </a>{' '}
          生成 Token
        </p>
      </SettingsSection>

      {/* Browserless Keys */}
      <SettingsSection
        title="Browserless API Keys"
        description="视频解析需要 Browserless，可添加多个 Key 自动轮换。也可以在服务端设置 BROWSERLESS_URL 作为默认值。"
      >
        <div className="flex items-end gap-2">
          <Input
            value={newKey}
            onChange={(event) => setNewKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addKey();
              }
            }}
            placeholder="输入 Browserless API Key..."
            autoComplete="off"
            spellCheck={false}
            variant="secondary"
            className="flex-1"
            aria-label="新的 Browserless API Key"
          />
          <Button isIconOnly variant="primary" aria-label="添加 Key" onPress={addKey}>
            <Plus size={18} aria-hidden />
          </Button>
        </div>

        {localKeys.length > 0 ? (
          <ul className="space-y-2">
            {localKeys.map((key, index) => (
              <li
                key={`${key}-${index}`}
                className="flex items-center justify-between gap-2 rounded-xl bg-surface-secondary px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Server size={15} aria-hidden />
                  </span>
                  <span className="truncate font-mono text-xs" title={key}>
                    {maskKey(key)}
                  </span>
                </div>
                <Button
                  isIconOnly
                  size="sm"
                  variant="danger-soft"
                  aria-label="删除 Key"
                  onPress={() => removeKey(index)}
                >
                  <Trash2 size={15} aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted">
            尚未添加 Key
          </div>
        )}

        <p className="text-xs text-muted">
          <a
            href="https://browserless.io"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline"
          >
            browserless.io <ExternalLink size={11} aria-hidden />
          </a>{' '}
          · 未填写时使用服务端默认配置
        </p>
      </SettingsSection>

      {/* 片源配置 */}
      <SettingsSection
        title="片源配置（JSON）"
        description="支持 Animeko 订阅格式、导出的单个数据源，或数据源数组。"
        actions={
          <>
            <Button size="sm" variant="tertiary" onPress={handleFormatJson}>
              <Wand2 size={13} aria-hidden />
              格式化
            </Button>
            <Button size="sm" variant="tertiary" onPress={() => fileInputRef.current?.click()}>
              <Upload size={13} aria-hidden />
              导入
            </Button>
            <Button size="sm" variant="tertiary" onPress={handleExportJson}>
              <Download size={13} aria-hidden />
              导出
            </Button>
            <Button size="sm" variant="danger-soft" onPress={handleClearSources}>
              <Trash2 size={13} aria-hidden />
              清空
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(event) => void handleImportFile(event)}
            />
          </>
        }
      >
        <TextArea
          value={localSourcesJson}
          onChange={(event) => setLocalSourcesJson(event.target.value)}
          aria-label="片源配置 JSON"
          spellCheck={false}
          variant="secondary"
          className="min-h-72 w-full font-mono text-xs leading-relaxed"
          placeholder='{"exportedMediaSourceDataList":{"mediaSources":[]}}'
        />

        <div className="space-y-3 rounded-xl bg-surface-secondary p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">
              有效片源：<span className="font-medium text-foreground">{parsed.sources.length}</span> 个
            </span>
            <Chip size="sm" variant="soft" color={parsed.errors.length === 0 ? 'success' : 'danger'}>
              {parsed.errors.length === 0 ? '配置有效' : `${parsed.errors.length} 个问题`}
            </Chip>
          </div>

          {parsed.sources.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parsed.sources.map((source) => (
                <Chip key={source.arguments.name} size="sm" variant="soft">
                  {source.arguments.name}
                  <span className="opacity-55">T{source.arguments.tier ?? 100}</span>
                </Chip>
              ))}
            </div>
          )}

          {parsed.errors.length > 0 && (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>配置问题</Alert.Title>
                <Alert.Description>
                  <ul className="list-inside list-disc space-y-1">
                    {parsed.errors.slice(0, 8).map((error, index) => (
                      <li key={index}>{error}</li>
                    ))}
                    {parsed.errors.length > 8 && <li>还有 {parsed.errors.length - 8} 个问题...</li>}
                  </ul>
                </Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          {parsed.warnings.length > 0 && (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>
                  <ul className="list-inside list-disc space-y-1">
                    {parsed.warnings.slice(0, 6).map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </Alert.Description>
              </Alert.Content>
            </Alert>
          )}
        </div>

        <p className="text-xs leading-relaxed text-muted">
          参考{' '}
          <a
            href="https://github.com/open-ani/animeko"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline"
          >
            github.com/open-ani/animeko <ExternalLink size={11} aria-hidden />
          </a>
        </p>
      </SettingsSection>

      {/* 片源诊断 */}
      <SettingsSection
        title="片源诊断"
        description="用一个关键词测试当前配置的每个片源，检查搜索与剧集解析是否正常。"
      >
        <div className="flex items-end gap-2">
          <Input
            value={diagKeyword}
            onChange={(event) => setDiagKeyword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleDiagnose();
              }
            }}
            placeholder="输入测试关键词，例如：芙莉莲"
            variant="secondary"
            className="flex-1"
            aria-label="片源测试关键词"
          />
          <Button variant="primary" isPending={diagRunning} onPress={() => void handleDiagnose()}>
            {({ isPending }) => (
              <>
                {isPending && <Spinner size="sm" color="current" />}
                测试
              </>
            )}
          </Button>
        </div>

        {diagItems.length > 0 && (
          <ul className="space-y-2">
            {diagItems.map((item) => (
              <li
                key={item.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-secondary px-3 py-2.5 text-xs"
              >
                <span className="font-medium">{item.name}</span>
                <span className="flex flex-wrap items-center gap-2 text-muted">
                  {item.status === 'pending' && (
                    <>
                      <Spinner size="sm" color="accent" />
                      测试中...
                    </>
                  )}
                  {item.status === 'error' && <span className="text-danger">{item.error}</span>}
                  {item.status === 'ok' && (
                    <>
                      <Chip
                        size="sm"
                        variant="soft"
                        color={item.resultCount ? 'success' : 'warning'}
                      >
                        {item.resultCount} 条搜索结果
                      </Chip>
                      {item.episodeCount !== undefined && (
                        <Chip
                          size="sm"
                          variant="soft"
                          color={item.episodeCount > 0 ? 'success' : 'danger'}
                        >
                          {item.episodeCount} 集
                        </Chip>
                      )}
                      {item.sampleTitle && (
                        <span className="max-w-48 truncate" title={item.sampleTitle}>
                          {item.sampleTitle}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      {/* 播放与缓存 */}
      <SettingsSection title="播放与缓存">
        <Switch isSelected={localAutoSync} onChange={setLocalAutoSync}>
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Label>播放时自动同步进度</Label>
            <Description>打开剧集后自动更新 Bangumi 看到第几集（需要 Token）</Description>
          </Switch.Content>
        </Switch>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-secondary p-3">
          <div>
            <p className="text-sm font-medium">本地缓存</p>
            <p className="mt-0.5 text-xs text-muted">
              {cacheStats.entries} 项 · {formatBytes(cacheStats.bytes)}
            </p>
          </div>
          <Button size="sm" variant="secondary" onPress={handleClearCache}>
            <Trash2 size={13} aria-hidden />
            清除缓存
          </Button>
        </div>
      </SettingsSection>

      {/* 保存栏 */}
      <div className="sticky bottom-20 z-30 md:bottom-4">
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-background/85 p-3 shadow-2xl ring-1 ring-border backdrop-blur-xl md:flex-row md:justify-end">
          {message && (
            <Alert status={message.type === 'success' ? 'success' : 'danger'} className="w-full py-2 md:w-auto">
              <Alert.Indicator>
                {message.type === 'success' ? (
                  <CheckCircle2 size={15} aria-hidden />
                ) : (
                  <AlertTriangle size={15} aria-hidden />
                )}
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{message.text}</Alert.Description>
              </Alert.Content>
            </Alert>
          )}
          <Button variant="primary" onPress={handleSave} className="w-full md:w-auto">
            <Save size={17} aria-hidden />
            保存设置
          </Button>
        </div>
      </div>
    </div>
  );
};
