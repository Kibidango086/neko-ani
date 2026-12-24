import { describe, expect, it } from 'vitest';
import {
  extractEpisodeNumber,
  matchesEpisode,
  pickFileForEpisode,
} from '../src/shared/bt';
import { filterItemsByEpisode } from '../api/_lib/bt';

describe('BT 集数识别', () => {
  it('匹配常见集数写法', () => {
    expect(matchesEpisode('[喵萌奶茶屋] 葬送的芙莉莲 [01][1080p]', 1)).toBe(true);
    expect(matchesEpisode('测试番剧 第 12 集', 12)).toBe(true);
    expect(matchesEpisode('测试番剧 EP05', 5)).toBe(true);
    expect(matchesEpisode('测试番剧 - 07v2 [1080p]', 7)).toBe(true);
    expect(matchesEpisode('测试番剧 01-28+SPx11', 15)).toBe(true);
    expect(matchesEpisode('测试番剧 01-28+SPx11', 30)).toBe(false);
    expect(matchesEpisode('测试番剧 [1080p][10bit]', 10)).toBe(false);
  });

  it('从标题提取集数', () => {
    expect(extractEpisodeNumber('测试番剧 第03集')).toBe(3);
    expect(extractEpisodeNumber('[字幕组] 测试番剧 - 08 [1080p].mp4')).toBe(8);
    expect(extractEpisodeNumber('测试番剧 [12]')).toBe(12);
  });

  it('按集数选择种子文件，否则优先 MP4 或最大文件', () => {
    const files = [
      { name: 'Show - 01.mkv', length: 500 },
      { name: 'Show - 02.mp4', length: 400 },
      { name: 'Show - 02.mkv', length: 600 },
      { name: 'Show - 03.mp4', length: 300 },
    ];
    expect(pickFileForEpisode(files, 2)?.name).toBe('Show - 02.mp4');
    expect(pickFileForEpisode(files, 3)?.name).toBe('Show - 03.mp4');
    expect(pickFileForEpisode(files, 99)?.name).toBe('Show - 02.mp4');
    expect(pickFileForEpisode([{ name: 'a.mkv', length: 10 }, { name: 'b.mkv', length: 20 }], 1)?.name).toBe(
      'b.mkv',
    );
  });

  it('filterItemsByEpisode 无匹配时返回全部并标记', () => {
    const items = [
      { id: 'a', title: '测试番剧 第01集', source: 'mikan' as const, magnet: 'magnet:?xt=urn:btih:a' },
      { id: 'b', title: '测试番剧 第02集', source: 'mikan' as const, magnet: 'magnet:?xt=urn:btih:b' },
    ];
    expect(filterItemsByEpisode(items, 2).items.map((i) => i.id)).toEqual(['b']);
    const none = filterItemsByEpisode(items, 9);
    expect(none.matched).toBe(false);
    expect(none.items).toHaveLength(2);
  });
});
