import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import {
  buildSearchUrl,
  getSearchKeyword,
  parseEpisodes,
  parseJsonSearchResults,
  parseSearchResults,
  splitForSearch,
} from '../src/shared/source-parser';
import type { SearchConfig } from '../src/shared/types';

function makeDoc(html: string): Document {
  return new JSDOM(html).window.document;
}

describe('search keyword', () => {
  it('替换关键词并编码', () => {
    const config: SearchConfig = { searchUrl: 'https://example.com/search?q={keyword}' };
    expect(buildSearchUrl(config, '葬送的芙莉莲')).toBe(
      'https://example.com/search?q=%E8%91%AC%E9%80%81%E7%9A%84%E8%8A%99%E8%8E%89%E8%8E%B2',
    );
  });

  it('默认只取第一个词并去除季数后缀', () => {
    expect(getSearchKeyword('葬送的芙莉莲 第二季')).toBe('葬送的芙莉莲');
    expect(getSearchKeyword('进击的巨人　最终季')).toBe('进击的巨人');
    expect(getSearchKeyword('NEW GAME!!')).toBe('NEW GAME');
    expect(getSearchKeyword('MF Ghost 2nd Season')).toBe('MF Ghost');
    expect(getSearchKeyword('Code Geass 反叛的鲁路修')).toBe('Code');
  });

  it('searchUseOnlyFirstWord=false 时保留全部片段', () => {
    expect(
      getSearchKeyword('进击的巨人 最终季', { removeSpecial: true, useOnlyFirstWord: false }),
    ).toBe('进击的巨人 最终季');
  });

  it('searchRemoveSpecial=false 时只按空格分词', () => {
    expect(splitForSearch('Re:Zero')).toContain('Re');
    expect(
      getSearchKeyword('K-ON!', { removeSpecial: false, useOnlyFirstWord: true }),
    ).toBe('K-ON!');
  });

  it('autoMatch 中的设置优先于旧字段', () => {
    const config: SearchConfig = {
      searchUrl: 'https://example.com/s/{keyword}',
      searchUseOnlyFirstWord: false,
      autoMatch: { searchUseOnlyFirstWord: true },
    };
    expect(buildSearchUrl(config, '进击的巨人 最终季')).toBe(
      'https://example.com/s/%E8%BF%9B%E5%87%BB%E7%9A%84%E5%B7%A8%E4%BA%BA',
    );
  });
});

describe('parseSearchResults', () => {
  const base = 'https://example.com/search?q=test';

  it('解析 format A（优先 title 属性）', () => {
    const doc = makeDoc(`
      <div>
        <a class="item" href="/subject/1" title="标题属性优先">正文</a>
        <a class="item" href="/subject/2">  别当欧尼酱了！ </a>
        <a class="item" href="https://example.com/subject/1">重复链接</a>
      </div>
    `);
    const config: SearchConfig = {
      searchUrl: base,
      subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: '.item' },
    };
    const results = parseSearchResults(doc, config, '测试源', 1, base);
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      sourceName: '测试源',
      sourceTier: 1,
      title: '标题属性优先',
      url: 'https://example.com/subject/1',
    });
    expect(results[1].title).toBe('别当欧尼酱了！');
  });

  it('解析 indexed 格式并支持 linkTemplate', () => {
    const doc = makeDoc(`
      <ul>
        <li><span class="name">番剧 A</span><a class="link" href="/a">A</a></li>
        <li><span class="name">番剧 B</span><a class="link" href="/b">B</a></li>
      </ul>
    `);
    const config: SearchConfig = {
      searchUrl: base,
      rawBaseUrl: 'https://site.example.com',
      subjectFormatId: 'indexed',
      selectorSubjectFormatIndexed: {
        selectNames: '.name',
        selectLinks: '.link',
        linkTemplate: '/detail{value}',
      },
    };
    const results = parseSearchResults(doc, config, '源', 2, base);
    expect(results.map((r) => r.title)).toEqual(['番剧 A', '番剧 B']);
    expect(results.map((r) => r.url)).toEqual([
      'https://site.example.com/detail/a',
      'https://site.example.com/detail/b',
    ]);
  });

  it('解析 json-path-indexed 并应用 rawBaseUrl + linkTemplate', () => {
    const config: SearchConfig = {
      searchUrl: 'https://www.mutefun.tv/index.php/ajax/suggest?mid=1&wd={keyword}',
      subjectFormatId: 'json-path-indexed',
      selectorSubjectFormatJsonPathIndexed: {
        selectLinks: "$.list[*]['id']",
        selectNames: "$.list[*]['name']",
        linkTemplate: '/voddetail/{value}.html',
      },
    };
    const json = JSON.stringify({
      code: 1,
      list: [
        { id: 987, name: '海贼王：红发歌姬' },
        { id: 1001, name: '测试番剧' },
      ],
    });
    const results = parseJsonSearchResults(json, config, '2k动漫', 1, 'https://www.mutefun.tv/suggest');
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      title: '海贼王：红发歌姬',
      url: 'https://www.mutefun.tv/voddetail/987.html',
    });
  });

  it('忽略非法链接并限制数量', () => {
    const links = Array.from({ length: 20 }, (_, i) => `<a class="item" href="/s/${i}">标题${i}</a>`);
    const doc = makeDoc(`<div><a class="item" href="javascript:void(0)">bad</a>${links.join('')}</div>`);
    const config: SearchConfig = {
      searchUrl: base,
      subjectFormatId: 'a',
      selectorSubjectFormatA: { selectLists: '.item' },
    };
    const results = parseSearchResults(doc, config, '源', 1, base);
    expect(results).toHaveLength(12);
    expect(results.every((r) => r.url.startsWith('https://'))).toBe(true);
  });
});

describe('parseEpisodes', () => {
  const detail = 'https://example.com/detail/123.html';

  it('index-grouped 按顺序配对频道与剧集列表，并解析命名分组', () => {
    const doc = makeDoc(`
      <div class="channel">主线A</div>
      <div class="ep-list"><a href="/ep/1">第 1 集</a></div>
      <div class="channel">主线B</div>
      <div class="ep-list">
        <a href="/ep/2">第 2 集</a>
        <a href="/ep/3">第 3 集</a>
      </div>
    `);
    const config: SearchConfig = {
      searchUrl: 'https://example.com',
      channelFormatId: 'index-grouped',
      selectorChannelFormatFlattened: {
        selectChannelNames: '.channel',
        matchChannelName: '^(?<ch>.+?)(\\d+)?$',
        selectEpisodeLists: '.ep-list',
        selectEpisodesFromList: 'a',
        matchEpisodeSortFromName: '第\\s*(?<ep>\\d+)\\s*集',
      },
    };
    const eps = parseEpisodes(doc, config, detail);
    expect(eps).toHaveLength(3);
    expect(eps[0]).toMatchObject({
      title: '第 1 集',
      url: 'https://example.com/ep/1',
      sort: '1',
      channel: '主线A',
    });
    expect(eps[2]).toMatchObject({ sort: '3', channel: '主线B' });
  });

  it('支持 selectEpisodeLinksFromList（剧集元素不是 <a>）', () => {
    const doc = makeDoc(`
      <div class="channel">主线</div>
      <div class="ep-list">
        <ul>
          <li>第1话</li>
          <li>第2话</li>
        </ul>
        <div class="links">
          <a href="/play/1"></a>
          <a href="/play/2"></a>
        </div>
      </div>
    `);
    const config: SearchConfig = {
      searchUrl: 'https://example.com',
      channelFormatId: 'index-grouped',
      selectorChannelFormatFlattened: {
        selectChannelNames: '.channel',
        selectEpisodeLists: '.ep-list',
        selectEpisodesFromList: 'li',
        selectEpisodeLinksFromList: '.links a',
        matchEpisodeSortFromName: '第(?<ep>.+)[话集]',
      },
    };
    const eps = parseEpisodes(doc, config, detail);
    expect(eps).toHaveLength(2);
    expect(eps[0]).toMatchObject({ title: '第1话', sort: '1', url: 'https://example.com/play/1' });
  });

  it('no-channel 模式支持 selectEpisodeLinks 与默认排序正则', () => {
    const doc = makeDoc(`
      <div class="episodes">
        <a href="ep/1">第01话</a>
        <a href="ep/2">第02话</a>
      </div>
    `);
    const config: SearchConfig = {
      searchUrl: 'https://example.com',
      channelFormatId: 'no-channel',
      selectorChannelFormatNoChannel: { selectEpisodes: '.episodes a' },
    };
    const eps = parseEpisodes(doc, config, detail);
    expect(eps.map((e) => e.sort)).toEqual(['1', '2']);
    expect(eps[0].url).toBe('https://example.com/detail/ep/1');
  });

  it('index-grouped 解析失败时回退到 no-channel', () => {
    const doc = makeDoc(`
      <div class="channels"></div>
      <div class="fallback"><a href="/p/1">第1集</a></div>
    `);
    const config: SearchConfig = {
      searchUrl: 'https://example.com',
      channelFormatId: 'index-grouped',
      selectorChannelFormatFlattened: {
        selectChannelNames: '.channel',
        selectEpisodeLists: '.ep-list',
        selectEpisodesFromList: 'a',
      },
      selectorChannelFormatNoChannel: { selectEpisodes: '.fallback a' },
    };
    const eps = parseEpisodes(doc, config, detail);
    expect(eps).toHaveLength(1);
    expect(eps[0].channel).toBeUndefined();
  });

  it('无剧集时返回空数组', () => {
    const doc = makeDoc('<div>nothing</div>');
    const config: SearchConfig = {
      searchUrl: 'https://example.com',
      selectorChannelFormatNoChannel: { selectEpisodes: 'a' },
    };
    expect(parseEpisodes(doc, config, detail)).toEqual([]);
  });
});
