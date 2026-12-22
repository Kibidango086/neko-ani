import { describe, expect, it } from 'vitest';
import { parseSourceSubscription, serializeSourceSubscription } from '../src/shared/source-schema';

const validSource = (name: string, tier?: number, factoryId = 'web-selector') => ({
  factoryId,
  version: 2,
  arguments: {
    name,
    tier,
    searchConfig: {
      searchUrl: 'https://example.com/search?q={keyword}',
      subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: '.item' },
    },
  },
});

describe('parseSourceSubscription', () => {
  it('解析旧版订阅并按 tier 升序排列', () => {
    const raw = JSON.stringify({
      exportedMediaSourceDataList: {
        mediaSources: [validSource('源B', 50), validSource('源A', 10), validSource('源C')],
      },
    });
    const result = parseSourceSubscription(raw);
    expect(result.errors).toEqual([]);
    expect(result.sources.map((s) => s.arguments.name)).toEqual(['源A', '源B', '源C']);
    expect(result.sources[2].arguments.tier).toBe(100);
  });

  it('支持官方订阅格式 mediaSources', () => {
    const raw = JSON.stringify({
      schemaVersion: 2,
      name: '测试订阅',
      mediaSources: [validSource('源A', 1)],
    });
    const result = parseSourceSubscription(raw);
    expect(result.errors).toEqual([]);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].arguments.name).toBe('源A');
  });

  it('支持直接数组形式', () => {
    const result = parseSourceSubscription(JSON.stringify([validSource('源A')]));
    expect(result.errors).toEqual([]);
    expect(result.sources).toHaveLength(1);
  });

  it('支持单个导出的数据源对象并保留 id / channelTiers', () => {
    const source = {
      id: 'xifan',
      factoryId: 'web-selector',
      version: 2,
      arguments: {
        name: '稀饭动漫',
        tier: 0,
        channelTiers: { 主线: 1 },
        searchConfig: { searchUrl: 'https://example.com/search?wd={keyword}' },
      },
    };
    const result = parseSourceSubscription(JSON.stringify(source));
    expect(result.errors).toEqual([]);
    expect(result.sources[0]).toMatchObject({
      id: 'xifan',
      factoryId: 'web-selector',
      arguments: { name: '稀饭动漫', tier: 0, channelTiers: { 主线: 1 } },
    });
  });

  it('接受 json-api 类型数据源', () => {
    const raw = JSON.stringify({
      factoryId: 'json-api',
      version: 1,
      arguments: {
        name: 'JSON 源',
        tier: 4,
        searchConfig: {
          baseUrl: 'https://api.example.com',
          search: { request: { url: 'https://api.example.com/search' } },
          subject: { request: { url: '/detail' }, episodes: { selectEpisodes: '$.data[*]' } },
        },
      },
    });
    const result = parseSourceSubscription(raw);
    expect(result.errors).toEqual([]);
    expect(result.sources[0].factoryId).toBe('json-api');
  });

  it('跳过不支持的工厂类型并给出警告', () => {
    const raw = JSON.stringify([validSource('正常源', 1), validSource('RSS源', 2, 'rss')]);
    const result = parseSourceSubscription(raw);
    expect(result.sources.map((s) => s.arguments.name)).toEqual(['正常源']);
    expect(result.warnings.some((w) => w.includes('暂不支持'))).toBe(true);
  });

  it('跳过无效源并记录错误', () => {
    const raw = JSON.stringify({
      exportedMediaSourceDataList: {
        mediaSources: [
          validSource('正常源'),
          { factoryId: 'web-selector', arguments: { name: '', searchConfig: { searchUrl: 'x' } } },
          { factoryId: 'web-selector', arguments: { name: '缺URL', searchConfig: {} } },
          null,
        ],
      },
    });
    const result = parseSourceSubscription(raw);
    expect(result.sources.map((s) => s.arguments.name)).toEqual(['正常源']);
    expect(result.errors).toHaveLength(3);
  });

  it('重名源只保留第一个并给出警告', () => {
    const raw = JSON.stringify({
      exportedMediaSourceDataList: { mediaSources: [validSource('重复'), validSource('重复')] },
    });
    const result = parseSourceSubscription(raw);
    expect(result.sources).toHaveLength(1);
    expect(result.warnings.some((w) => w.includes('重复'))).toBe(true);
  });

  it('缺少 keyword 占位符时给出警告', () => {
    const raw = JSON.stringify({
      exportedMediaSourceDataList: {
        mediaSources: [
          {
            factoryId: 'web-selector',
            version: 1,
            arguments: { name: '源', searchConfig: { searchUrl: 'https://example.com/search' } },
          },
        ],
      },
    });
    const result = parseSourceSubscription(raw);
    expect(result.sources).toHaveLength(1);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('处理非法 JSON 与空字符串', () => {
    expect(parseSourceSubscription('not json').errors[0]).toContain('JSON');
    expect(parseSourceSubscription('   ')).toEqual({ sources: [], errors: [], warnings: [] });
  });

  it('序列化后可再次解析', () => {
    const raw = JSON.stringify({
      exportedMediaSourceDataList: { mediaSources: [validSource('源A', 5)] },
    });
    const parsed = parseSourceSubscription(raw);
    const roundTrip = parseSourceSubscription(serializeSourceSubscription(parsed.sources));
    expect(roundTrip.sources).toHaveLength(1);
    expect(roundTrip.sources[0].arguments.name).toBe('源A');
  });
});
