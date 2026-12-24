import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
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
import { Button } from '@/components/ui/button';
import { Expandable, ExpandableContent } from '@/components/ui/expandable';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TextAnimate } from '@/components/ui/text-animate';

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

const Section: React.FC<{
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, description, actions, children }) => (
  <section className="space-y-4 border-t border-border pt-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </section>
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
  const [diagOpen, setDiagOpen] = useState(false);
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
      <header>
        <TextAnimate
          as="h1"
          text="设置"
          className="text-2xl font-semibold tracking-tight md:text-3xl"
        />
        <p className="mt-1.5 text-sm text-muted-foreground">
          配置 Bangumi、Browserless 与片源订阅。所有密钥仅保存在本机浏览器。
        </p>
      </header>

      {/* 油猴脚本状态 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
        <div className="flex items-start gap-2.5">
          {userscriptReady ? (
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          ) : (
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          )}
          <div>
            <p className="text-sm font-medium">
              {userscriptReady ? '油猴脚本已就绪' : '油猴脚本未就绪'}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {userscriptReady
                ? `当前版本 v${version}，全部功能可用`
                : userscriptStatus === 'outdated'
                  ? `当前 v${version ?? '未知'}，需要 v${requiredVersion}+`
                  : `需要安装 v${requiredVersion}+（Tampermonkey）`}
            </p>
          </div>
        </div>
        {!userscriptReady && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleInstallUserscript}>
              安装 / 更新
            </Button>
            <Button size="sm" variant="ghost" onClick={check}>
              <RefreshCw aria-hidden />
              重新检测
            </Button>
          </div>
        )}
      </div>

      {/* Bangumi Token */}
      <Section
        title="Bangumi Access Token"
        description="用于同步收藏与观看进度，仅保存在本机浏览器。"
      >
        <div className="space-y-2">
          <Label htmlFor="bangumi-token">Access Token</Label>
          <div className="flex items-center gap-2">
            <Input
              id="bangumi-token"
              type={showToken ? 'text' : 'password'}
              value={localToken}
              onChange={(event) => setLocalToken(event.target.value)}
              placeholder="粘贴你的 Access Token..."
              autoComplete="off"
              spellCheck={false}
              className="h-10 flex-1"
            />
            <Button
              size="icon"
              variant="outline"
              aria-label={showToken ? '隐藏 Token' : '显示 Token'}
              onClick={() => setShowToken((v) => !v)}
            >
              {showToken ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            前往{' '}
            <a
              href="https://next.bgm.tv/demo/access-token"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              next.bgm.tv/demo/access-token <ExternalLink className="size-3" aria-hidden />
            </a>{' '}
            生成 Token
          </p>
        </div>
      </Section>

      {/* Browserless Keys */}
      <Section
        title="Browserless API Keys"
        description="视频解析需要 Browserless，可添加多个 Key 自动轮换。也可以在服务端设置 BROWSERLESS_URL 作为默认值。"
      >
        <div className="flex items-center gap-2">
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
            aria-label="新的 Browserless API Key"
            className="h-10 flex-1"
          />
          <Button size="icon" aria-label="添加 Key" onClick={addKey}>
            <Plus aria-hidden />
          </Button>
        </div>

        {localKeys.length > 0 ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {localKeys.map((key, index) => (
              <li key={`${key}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate font-mono text-xs" title={key}>
                  {maskKey(key)}
                </span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="删除 Key"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => removeKey(index)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
            尚未添加 Key
          </p>
        )}

        <p className="text-xs text-muted-foreground">
          <a
            href="https://browserless.io"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            browserless.io <ExternalLink className="size-3" aria-hidden />
          </a>{' '}
          · 未填写时使用服务端默认配置
        </p>
      </Section>

      {/* 片源配置 */}
      <Section
        title="片源配置（JSON）"
        description="支持 Animeko 订阅格式、导出的单个数据源，或数据源数组。"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={handleFormatJson}>
              <Wand2 aria-hidden />
              格式化
            </Button>
            <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
              <Upload aria-hidden />
              导入
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportJson}>
              <Download aria-hidden />
              导出
            </Button>
            <Button size="sm" variant="ghost" onClick={handleClearSources}>
              <Trash2 aria-hidden />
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
        <Textarea
          value={localSourcesJson}
          onChange={(event) => setLocalSourcesJson(event.target.value)}
          aria-label="片源配置 JSON"
          spellCheck={false}
          className="min-h-72 w-full font-mono text-xs leading-relaxed"
          placeholder='{"exportedMediaSourceDataList":{"mediaSources":[]}}'
        />

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              有效片源：<span className="text-foreground">{parsed.sources.length}</span> 个
            </span>
            <span
              className={`inline-flex items-center gap-1.5 ${
                parsed.errors.length === 0 ? 'text-primary' : 'text-destructive'
              }`}
            >
              {parsed.errors.length === 0 ? (
                <>
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  配置有效
                </>
              ) : (
                <>
                  <AlertTriangle className="size-3.5" aria-hidden />
                  {parsed.errors.length} 个问题
                </>
              )}
            </span>
          </div>

          {parsed.sources.length > 0 && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {parsed.sources.map((source) => (
                <li key={source.arguments.name}>
                  {source.arguments.name}
                  <span className="ml-1 opacity-70">T{source.arguments.tier ?? 100}</span>
                </li>
              ))}
            </ul>
          )}

          {parsed.errors.length > 0 && (
            <ul className="space-y-1 text-xs text-destructive">
              {parsed.errors.slice(0, 8).map((error, index) => (
                <li key={index} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>{error}</span>
                </li>
              ))}
              {parsed.errors.length > 8 && <li>还有 {parsed.errors.length - 8} 个问题...</li>}
            </ul>
          )}

          {parsed.warnings.length > 0 && (
            <ul className="space-y-1 text-xs text-muted-foreground">
              {parsed.warnings.slice(0, 6).map((warning, index) => (
                <li key={index} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          参考{' '}
          <a
            href="https://github.com/open-ani/animeko"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary hover:underline"
          >
            github.com/open-ani/animeko <ExternalLink className="size-3" aria-hidden />
          </a>
        </p>
      </Section>

      {/* 片源诊断 */}
      <Expandable expanded={diagOpen} onToggle={() => setDiagOpen((v) => !v)}>
        <div className="space-y-4 border-t border-border pt-6">
          <button
            type="button"
            aria-expanded={diagOpen}
            onClick={() => setDiagOpen((v) => !v)}
            className="flex w-full items-start justify-between gap-4 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <span>
              <span className="block text-base font-semibold">片源诊断</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                用一个关键词测试当前配置的每个片源，检查搜索与剧集解析是否正常。
              </span>
            </span>
            <motion.span
              animate={{ rotate: diagOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
              className="mt-0.5 shrink-0"
            >
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
            </motion.span>
          </button>

          <ExpandableContent>
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-2">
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
                  aria-label="片源测试关键词"
                  className="h-10 flex-1"
                />
                <Button disabled={diagRunning} onClick={() => void handleDiagnose()}>
                  {diagRunning && <Spinner className="size-4" />}
                  测试
                </Button>
              </div>

              {diagItems.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {diagItems.map((item) => (
                    <li
                      key={item.name}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <span className="font-medium">{item.name}</span>
                      <span className="flex min-w-0 flex-wrap items-center gap-2 text-muted-foreground">
                        {item.status === 'pending' && (
                          <>
                            <Spinner className="size-3" />
                            测试中...
                          </>
                        )}
                        {item.status === 'error' && (
                          <span className="text-destructive">{item.error}</span>
                        )}
                        {item.status === 'ok' && (
                          <>
                            <span>
                              {item.resultCount} 条结果
                              {item.episodeCount !== undefined ? ` · ${item.episodeCount} 集` : ''}
                            </span>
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
            </div>
          </ExpandableContent>
        </div>
      </Expandable>

      {/* 播放与缓存 */}
      <Section title="播放与缓存">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="auto-sync">播放时自动同步进度</Label>
            <p className="text-xs text-muted-foreground">
              打开剧集后自动更新 Bangumi 看到第几集（需要 Token）
            </p>
          </div>
          <Switch id="auto-sync" checked={localAutoSync} onCheckedChange={setLocalAutoSync} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <p className="text-sm font-medium">本地缓存</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {cacheStats.entries} 项 · {formatBytes(cacheStats.bytes)}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={handleClearCache}>
            <Trash2 aria-hidden />
            清除缓存
          </Button>
        </div>
      </Section>

      {/* 保存栏 */}
      <div className="sticky bottom-16 z-30 border-t border-border bg-background py-3 md:bottom-0">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <AnimatePresence initial={false}>
            {message && (
              <motion.p
                key={message.text}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className={`inline-flex items-center gap-1.5 text-xs ${
                  message.type === 'success' ? 'text-primary' : 'text-destructive'
                }`}
              >
                {message.type === 'success' ? (
                  <CheckCircle2 className="size-3.5" aria-hidden />
                ) : (
                  <AlertTriangle className="size-3.5" aria-hidden />
                )}
                {message.text}
              </motion.p>
            )}
          </AnimatePresence>
          <Button onClick={handleSave}>
            <Save aria-hidden />
            保存设置
          </Button>
        </div>
      </div>
    </div>
  );
};
