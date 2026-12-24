import { describe, expect, it } from 'vitest';
import { convertKazumiRule, mergeSources } from '../src/data/sources/sync';
import { applySyncChoices, partitionIncoming } from '../src/shared/source-sync';
import type { KazumiRule, MediaSource } from '../src/shared/types';

const rule: KazumiRule = {
  name: '7sefun',
  version: '1.3',
  baseURL: 'https://www.7sefun.top/',
  searchURL: 'https://www.7sefun.top/vodsearch/-------------.html?wd=@keyword',
  searchList: '//div[2]/div[2]/div[2]/div[2]/div',
  searchName: '//div[2]/text()',
  searchResult: '//a',
  chapterRoads: '//div[2]/div[2]/div[2]/div/div[2]/div[1]//div',
  chapterResult: '//a',
};

const source = (name: string, tier = 10): MediaSource => ({
  factoryId: 'web-selector',
  version: 2,
  arguments: {
    name,
    tier,
    searchConfig: { searchUrl: 'https://example.com/search?q={keyword}' },
  },
});

describe('Kazumi 规则转换', () => {
  it('转换为 kazumi 工厂并生成 matchVideo 配置', () => {
    const converted = convertKazumiRule(rule);
    expect(converted).toMatchObject({
      factoryId: 'kazumi',
      id: 'kazumi-7sefun',
      arguments: {
        name: '7sefun',
        tier: 60,
        searchConfig: {
          searchUrl: rule.searchURL,
          rawBaseUrl: rule.baseURL,
          kazumi: rule,
        },
      },
    });
    expect(converted?.arguments.searchConfig.matchVideo?.matchVideoUrl).toContain('m3u8');
    expect(converted?.arguments.searchConfig.matchVideo?.addHeadersToVideo?.referer).toBe(
      'https://www.7sefun.top/',
    );
  });

  it('缺少必需字段时返回 null', () => {
    expect(convertKazumiRule({ ...rule, chapterRoads: '' })).toBeNull();
  });
});

describe('mergeSources', () => {
  it('同名保留现有配置，只追加新片源', () => {
    const existing = [source('已有源', 1), source('同名源', 2)];
    const incoming = [
      { ...source('同名源', 99), id: 'remote-same' },
      source('新源B', 30),
      source('新源A', 5),
      source('新源A', 40),
    ];
    const result = mergeSources(existing, incoming);
    expect(result.kept).toBe(1);
    expect(result.added.map((s) => s.arguments.name)).toEqual(['新源A', '新源B']);
    expect(result.merged.map((s) => s.arguments.name)).toEqual([
      '已有源',
      '同名源',
      '新源A',
      '新源B',
    ]);
    expect(result.merged[1].arguments.tier).toBe(2);
  });
});

describe('同步冲突处理', () => {
  it('partitionIncoming 区分新增与同名冲突并去重', () => {
    const existing = [source('已有源', 1), source('同名源', 2)];
    const incoming = [
      { ...source('同名源', 99), id: 'remote' },
      source('新源B', 30),
      source('新源A', 5),
      source('新源A', 40),
    ];
    const part = partitionIncoming(existing, incoming);
    expect(part.conflicts.map((c) => c.name)).toEqual(['同名源']);
    expect(part.additions.map((s) => s.arguments.name)).toEqual(['新源A', '新源B']);
    expect(part.duplicates).toBe(1);
  });

  it('applySyncChoices 按逐个选择保留或覆盖', () => {
    const existing = [source('A', 1), source('B', 2)];
    const incoming = [source('A', 10), source('B', 20)];
    const part = partitionIncoming(existing, incoming);
    const result = applySyncChoices(existing, part.additions, part.conflicts, {
      A: 'overwrite',
      B: 'keep',
    });
    expect(result.overwritten).toBe(1);
    expect(result.kept).toBe(1);
    expect(result.merged.find((s) => s.arguments.name === 'A')?.arguments.tier).toBe(10);
    expect(result.merged.find((s) => s.arguments.name === 'B')?.arguments.tier).toBe(2);
  });

  it('全部覆盖与全部保留', () => {
    const existing = [source('A', 1), source('B', 2)];
    const incoming = [source('A', 10), source('B', 20), source('C', 3)];
    const part = partitionIncoming(existing, incoming);
    const keepAll = applySyncChoices(existing, part.additions, part.conflicts, {
      A: 'keep',
      B: 'keep',
    });
    expect(keepAll.merged.map((s) => s.arguments.name)).toEqual(['A', 'B', 'C']);
    expect(keepAll.merged[0].arguments.tier).toBe(1);

    const overwriteAll = applySyncChoices(existing, part.additions, part.conflicts, {
      A: 'overwrite',
      B: 'overwrite',
    });
    expect(overwriteAll.merged.map((s) => s.arguments.tier)).toEqual([10, 20, 3]);
    expect(overwriteAll.overwritten).toBe(2);
    expect(overwriteAll.added).toBe(1);
  });
});
