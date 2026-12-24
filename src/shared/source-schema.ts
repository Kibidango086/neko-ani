import type { MediaSource, SearchConfig, SourceSubscription } from './types.js';

export interface SourceParseResult {
  sources: MediaSource[];
  errors: string[];
  warnings: string[];
}

const DEFAULT_TIER = 100;
const SUPPORTED_FACTORIES = new Set(['web-selector', 'json-api', 'kazumi']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function extractRawList(root: unknown): unknown[] | null {
  if (Array.isArray(root)) return root;
  if (!isRecord(root)) return null;
  const exported = root.exportedMediaSourceDataList;
  if (isRecord(exported) && Array.isArray(exported.mediaSources)) {
    return exported.mediaSources;
  }
  if (Array.isArray(root.mediaSources)) return root.mediaSources;
  // 单个导出的数据源对象（Animeko 导出/订阅仓库中的常见格式）
  if (typeof root.factoryId === 'string' && isRecord(root.arguments)) {
    return [root];
  }
  return null;
}

function validateWebSelectorSearchConfig(searchConfig: Record<string, unknown>): string | null {
  if (typeof searchConfig.searchUrl !== 'string' || !searchConfig.searchUrl.trim()) {
    return 'searchConfig.searchUrl 缺失或为空';
  }
  return null;
}

function validateKazumiSearchConfig(searchConfig: Record<string, unknown>): string | null {
  const rule = isRecord(searchConfig.kazumi) ? searchConfig.kazumi : null;
  if (!rule) return 'searchConfig.kazumi 缺失';
  for (const field of ['searchURL', 'searchList', 'searchName', 'searchResult', 'chapterRoads', 'chapterResult']) {
    if (typeof rule[field] !== 'string' || !String(rule[field]).trim()) {
      return `searchConfig.kazumi.${field} 缺失`;
    }
  }
  return null;
}

function validateJsonApiSearchConfig(searchConfig: Record<string, unknown>): string | null {
  const search = isRecord(searchConfig.search) ? searchConfig.search : null;
  const request = search && isRecord(search.request) ? search.request : null;
  const subject = isRecord(searchConfig.subject) ? searchConfig.subject : null;
  const subjectRequest = subject && isRecord(subject.request) ? subject.request : null;
  const baseUrl = typeof searchConfig.baseUrl === 'string' ? searchConfig.baseUrl.trim() : '';

  if (!request || typeof request.url !== 'string' || !request.url.trim()) {
    return 'searchConfig.search.request.url 缺失';
  }
  if (!baseUrl && !/^https?:\/\//i.test(request.url)) {
    return 'searchConfig.baseUrl 缺失，且搜索请求不是绝对地址';
  }
  if (!subjectRequest || typeof subjectRequest.url !== 'string' || !subjectRequest.url.trim()) {
    return 'searchConfig.subject.request.url 缺失';
  }
  return null;
}

/**
 * 解析并校验 Animeko 片源配置。支持：
 * - 官方订阅文件：`{ schemaVersion, mediaSources: [...] }`
 * - 旧版订阅：`{ exportedMediaSourceDataList: { mediaSources: [...] } }`
 * - 导出的单个数据源：`{ factoryId, version, arguments }`
 * - 直接数组：`[source, ...]`
 */
export function parseSourceSubscription(raw: string): SourceParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sources: MediaSource[] = [];

  const trimmed = raw?.trim();
  if (!trimmed) return { sources, errors, warnings };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    errors.push(`JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
    return { sources, errors, warnings };
  }

  const list = extractRawList(parsed);
  if (!list) {
    errors.push(
      '未找到片源列表（支持 mediaSources / exportedMediaSourceDataList.mediaSources / 单个导出数据源）',
    );
    return { sources, errors, warnings };
  }

  const seenNames = new Set<string>();

  list.forEach((item, index) => {
    const label = `第 ${index + 1} 个片源`;
    if (!isRecord(item)) {
      errors.push(`${label}：不是对象`);
      return;
    }

    const args = item.arguments;
    if (!isRecord(args)) {
      errors.push(`${label}：缺少 arguments`);
      return;
    }

    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name) {
      errors.push(`${label}：缺少 arguments.name`);
      return;
    }

    if (seenNames.has(name)) {
      warnings.push(`片源「${name}」重复，已忽略后出现的配置`);
      return;
    }

    const factoryId = typeof item.factoryId === 'string' ? item.factoryId.trim() : 'web-selector';
    if (!SUPPORTED_FACTORIES.has(factoryId)) {
      warnings.push(`片源「${name}」类型 ${factoryId || '未知'} 暂不支持，已跳过`);
      return;
    }

    const searchConfig = args.searchConfig;
    if (!isRecord(searchConfig)) {
      errors.push(`片源「${name}」：缺少 arguments.searchConfig`);
      return;
    }

    const configError =
      factoryId === 'json-api'
        ? validateJsonApiSearchConfig(searchConfig)
        : factoryId === 'kazumi'
          ? validateKazumiSearchConfig(searchConfig)
          : validateWebSelectorSearchConfig(searchConfig);
    if (configError) {
      errors.push(`片源「${name}」：${configError}`);
      return;
    }

    if (
      factoryId === 'web-selector' &&
      typeof searchConfig.searchUrl === 'string' &&
      !searchConfig.searchUrl.includes('{keyword}')
    ) {
      warnings.push(`片源「${name}」：searchUrl 不包含 {keyword}，搜索可能无法使用关键词`);
    }

    const tier =
      typeof args.tier === 'number' && Number.isFinite(args.tier) ? args.tier : DEFAULT_TIER;

    const normalized: MediaSource = {
      id: typeof item.id === 'string' ? item.id : undefined,
      tags: Array.isArray(item.tags)
        ? item.tags.filter((t): t is string => typeof t === 'string')
        : undefined,
      factoryId,
      version: typeof item.version === 'number' && Number.isFinite(item.version) ? item.version : 1,
      arguments: {
        name,
        description: typeof args.description === 'string' ? args.description : undefined,
        iconUrl: typeof args.iconUrl === 'string' ? args.iconUrl : undefined,
        tier,
        channelTiers: isRecord(args.channelTiers)
          ? Object.fromEntries(
              Object.entries(args.channelTiers).filter(
                (entry): entry is [string, number] => typeof entry[1] === 'number',
              ),
            )
          : undefined,
        searchConfig: searchConfig as unknown as SearchConfig,
      },
    };

    seenNames.add(name);
    sources.push(normalized);
  });

  sources.sort((a, b) => (a.arguments.tier ?? DEFAULT_TIER) - (b.arguments.tier ?? DEFAULT_TIER));

  return { sources, errors, warnings };
}

/** 将片源配置序列化为标准订阅 JSON，便于格式化/导出。 */
export function serializeSourceSubscription(sources: MediaSource[]): string {
  const payload: SourceSubscription = {
    exportedMediaSourceDataList: { mediaSources: sources },
  };
  return JSON.stringify(payload, null, 2);
}
