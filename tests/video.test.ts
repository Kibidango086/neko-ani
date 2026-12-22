import { describe, expect, it } from 'vitest';
import {
  chooseBestVideoUrl,
  cleanVideoUrl,
  detectStreamType,
  extractIframeUrls,
  extractMacCmsVideoUrl,
  findUrlInHtml,
  findVideoUrlInHtml,
  isPrivateHostname,
  isSafeHttpUrl,
  matchUrlByPattern,
  toHttpsUrl,
} from '../src/shared/video';

describe('cleanVideoUrl', () => {
  it('处理嵌套 URL 与转义', () => {
    expect(cleanVideoUrl('https://a.com/player?url=https://b.com/video.m3u8')).toBe(
      'https://b.com/video.m3u8',
    );
    expect(cleanVideoUrl('https:\\/\\/b.com\\/video.mp4')).toBe('https://b.com/video.mp4');
    expect(cleanVideoUrl('"https://b.com/v.m3u8"')).toBe('https://b.com/v.m3u8');
  });
});

describe('findUrlInHtml', () => {
  it('支持命名分组 v 与普通分组', () => {
    expect(findUrlInHtml(`var u = "https:\\/\\/cdn.com\\/a.m3u8";`, '"(?<v>https[^"]+)"')).toBe(
      'https://cdn.com/a.m3u8',
    );
    expect(findUrlInHtml(`<source src="https://cdn.com/v.mp4">`, 'src="([^"]+)"')).toBe(
      'https://cdn.com/v.mp4',
    );
  });

  it('非法正则返回 null', () => {
    expect(findUrlInHtml('abc', '(')).toBeNull();
  });
});

describe('chooseBestVideoUrl', () => {
  it('优先 m3u8，忽略 ts 分片', () => {
    expect(
      chooseBestVideoUrl([
        'https://cdn.com/seg-1.ts',
        'https://cdn.com/video.mp4',
        'https://cdn.com/master.m3u8',
      ]),
    ).toBe('https://cdn.com/master.m3u8');
  });

  it('只有 ts 或非法地址时返回 null', () => {
    expect(chooseBestVideoUrl(['https://cdn.com/1.ts', 'not-a-url'])).toBeNull();
  });
});

describe('extractIframeUrls', () => {
  it('解析相对地址并去重', () => {
    const html = `
      <iframe src="/player/1"></iframe>
      <iframe src='https://other.com/p?x=1&amp;y=2'></iframe>
      <iframe src="/player/1"></iframe>
    `;
    expect(extractIframeUrls(html, 'https://site.com/page')).toEqual([
      'https://site.com/player/1',
      'https://other.com/p?x=1&y=2',
    ]);
  });
});

describe('detectStreamType', () => {
  it('识别 HLS 与原生直链', () => {
    expect(detectStreamType('https://cdn.com/a.m3u8?token=1')).toBe('hls');
    expect(detectStreamType('https://cdn.com/a.mp4')).toBe('native');
    expect(detectStreamType('https://cdn.com/playlist?id=1')).toBe('hls');
  });
});

describe('URL 安全校验', () => {
  it('识别内网地址', () => {
    expect(isPrivateHostname('localhost')).toBe(true);
    expect(isPrivateHostname('127.0.0.1')).toBe(true);
    expect(isPrivateHostname('192.168.1.10')).toBe(true);
    expect(isPrivateHostname('10.0.0.5')).toBe(true);
    expect(isPrivateHostname('172.16.0.1')).toBe(true);
    expect(isPrivateHostname('api.example.com')).toBe(false);
    expect(isPrivateHostname('8.8.8.8')).toBe(false);
  });

  it('只允许公网 http(s)', () => {
    expect(isSafeHttpUrl('https://example.com/a')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1/a')).toBe(false);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
  });

  it('升级图片地址到 https', () => {
    expect(toHttpsUrl('http://lain.bgm.tv/a.jpg')).toBe('https://lain.bgm.tv/a.jpg');
    expect(toHttpsUrl('//lain.bgm.tv/a.jpg')).toBe('https://lain.bgm.tv/a.jpg');
    expect(toHttpsUrl(undefined)).toBeUndefined();
  });
});

describe('视频正则与 macCMS', () => {
  it('matchUrlByPattern 支持内联 (?i) 与命名分组 v', () => {
    expect(
      matchUrlByPattern(
        'https://cdn.com/video.mp4',
        '(?i)(?:^|[?&]url=)(?<v>https?://[^?#\\s]+?\\.(?:m3u8|mp4))(?:&|$)',
      ),
    ).toBe('https://cdn.com/video.mp4');
  });

  it('findVideoUrlInHtml 支持锚定正则逐 URL 匹配', () => {
    const html = `<script>var player = {"url":"https://cdn.com/a.m3u8?token=1"}</script>`;
    expect(
      findVideoUrlInHtml(html, '(?<v>^https?://[^\\s]+\\.(mp4|m3u8)(\\?.*)?$)'),
    ).toBe('https://cdn.com/a.m3u8?token=1');
  });

  it('解码 macCMS encrypt=2 播放地址', () => {
    const encoded = Buffer.from(
      '%68%74%74%70%73%3A%2F%2F%61%6E%61%2E%67%69%72%69%67%69%72%69%6C%6F%76%65%2E%63%6F%6D%2F%7A%69%6A%69%61%6E%2F%30%31%2E%6D%70%34',
      'utf8',
    ).toString('base64');
    const html = `<script>var player_aaaa={"flag":"play","encrypt":2,"vod_data":{"vod_name":"x"},"url":"${encoded}","from":"m2"}</script>`;
    expect(extractMacCmsVideoUrl(html)).toBe(
      'https://ana.girigirilove.com/zijian/01.mp4',
    );
  });

  it('不解码未知加密方式的 macCMS 地址', () => {
    const html = `<script>var player_aaaa={"encrypt":3,"url":"mute-abc"}</script>`;
    expect(extractMacCmsVideoUrl(html)).toBeNull();
  });
});
