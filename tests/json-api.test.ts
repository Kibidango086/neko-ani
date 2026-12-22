import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJsonApiEpisodes, resolveJsonApiVideoUrl, searchJsonApiSource } from '../src/data/sources/json-api';
import type { MediaSource } from '../src/shared/types';

const source: MediaSource = {
  factoryId: 'json-api',
  version: 1,
  arguments: {
    name: 'JSON 测试源',
    tier: 1,
    searchConfig: {
      searchUrl: '',
      baseUrl: 'https://api.example.com',
      headers: 'X-Api-Key: secret',
      autoMatch: { searchUseOnlyFirstWord: true, searchRemoveSpecial: true },
      search: {
        request: { url: 'https://api.example.com/search?q={keyword}&page={page}&size={pageSize}', method: 'GET' },
        pageSize: 5,
        selectItems: '$.data[*]',
        selectName: '$.title',
        selectId: '$.id',
        subjectUrlTemplate: 'https://site.example.com/anime/{id}',
      },
      subject: {
        request: { url: '/detail', method: 'POST', body: '{"id":"{id}"}' },
        channelFormatId: 'grouped',
        channelFormatGrouped: { selectChannels: '$.sources[*]', selectChannelName: '$.name' },
        episodes: {
          selectEpisodes: '$.episodes[*]',
          selectName: '$.title',
          selectId: '$.id',
          selectSort: '$.number',
          selectType: '$.kind',
          nameTemplate: '{sort} {name}',
          episodeUrlTemplate: 'https://site.example.com/play/{id}',
        },
      },
      play: {
        request: { url: '/play', method: 'POST', body: '{"episode_id":"{id}"}' },
        selectCandidates: '$.candidates[*]',
        selectCandidateChannel: '$.source',
        selectVideoUrl: '$.url',
        fallbackToFirstCandidate: true,
        referer: 'https://site.example.com/',
      },
    },
  },
};

const calls: Array<{ url: string; method?: string; headers?: Record<string, string>; body?: string }> = [];

const mockBridgeFetch = vi.fn(async (url: string, options: any = {}) => {
  calls.push({ url, method: options.method, headers: options.headers, body: options.body });
  let payload: unknown = {};
  if (url.includes('/search')) {
    payload = { data: [{ id: 'a1', title: '测试番剧' }] };
  } else if (url.endsWith('/detail')) {
    payload = {
      sources: [
        {
          name: '主线',
          episodes: [
            { id: 'e1', title: '第1集', number: 1, kind: 'main' },
            { id: 'e2', title: '特别篇', number: 1, kind: 'sp' },
          ],
        },
      ],
    };
  } else if (url.endsWith('/play')) {
    payload = {
      candidates: [
        { source: '备用', url: 'https://cdn.example.com/other.mp4' },
        { source: '主线', url: 'https://cdn.example.com/main.m3u8' },
      ],
    };
  }
  return { status: 200, data: JSON.stringify(payload), headers: '', finalUrl: url };
});

afterEach(() => {
  delete (globalThis as any).window;
  calls.length = 0;
  mockBridgeFetch.mockClear();
});

function installBridge() {
  (globalThis as any).window = {
    NEKO_ANI_BRIDGE: { version: '3.0', fetch: mockBridgeFetch },
  };
}

describe('json-api 数据源', () => {
  it('搜索、剧集与播放请求模板正确', async () => {
    installBridge();
    const results = await searchJsonApiSource(source, '测试番剧 第二季');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: '测试番剧',
      url: 'https://site.example.com/anime/a1',
    });

    const searchCall = calls.find((c) => c.url.includes('/search'));
    expect(searchCall?.url).toContain('q=%E6%B5%8B%E8%AF%95%E7%95%AA%E5%89%A7');
    expect(searchCall?.headers?.['X-Api-Key']).toBe('secret');

    const episodes = await getJsonApiEpisodes(source, 'https://site.example.com/anime/a1');
    expect(episodes).toHaveLength(2);
    expect(episodes[0]).toMatchObject({
      title: '1 第1集',
      sort: '1',
      channel: '主线',
      url: 'https://site.example.com/play/e1',
    });
    expect(episodes[1].title).toContain('[SP]');
    expect(episodes[1].sort).toBe('SP1');

    const detailCall = calls.find((c) => c.url.endsWith('/detail'));
    expect(detailCall?.method).toBe('POST');
    expect(detailCall?.body).toBe('{"id":"a1"}');

    const videoUrl = await resolveJsonApiVideoUrl(source, episodes[0]);
    expect(videoUrl).toBe('https://cdn.example.com/main.m3u8');
    const playCall = calls.find((c) => c.url.endsWith('/play'));
    expect(playCall?.body).toBe('{"episode_id":"e1"}');
  });

  it('候选线路不匹配时回退到第一条候选', async () => {
    installBridge();
    const videoUrl = await resolveJsonApiVideoUrl(source, {
      title: '第1集',
      url: 'https://site.example.com/play/e1',
      sort: '1',
      channel: '不存在的线路',
      id: 'e1',
      subjectId: 'a1',
    });
    expect(videoUrl).toBe('https://cdn.example.com/other.mp4');
  });
});
