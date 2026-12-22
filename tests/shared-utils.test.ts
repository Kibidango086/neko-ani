import { describe, expect, it } from 'vitest';
import { evaluateJsonPath, selectFirstString, selectStringList } from '../src/shared/jsonpath';
import {
  extractTemplateVariables,
  parseHeaderLines,
  substituteTemplate,
} from '../src/shared/template';
import { compileRegex, findNamedGroupOrText } from '../src/shared/regex';

describe('jsonpath', () => {
  const json = {
    info: {
      rows: [
        { vod_id: 6547, vod_name: '海贼王女' },
        { vod_id: 6548, vod_name: '另一部' },
      ],
    },
    list: [
      { id: 987, name: '红发歌姬' },
      { id: 1001, name: '测试' },
    ],
  };

  it('支持 $.a.b 与 [*]', () => {
    expect(selectStringList(json, '$.info.rows[*].vod_id')).toEqual(['6547', '6548']);
    expect(selectStringList(json, '$.info.rows[*].vod_name')).toEqual(['海贼王女', '另一部']);
  });

  it('支持多 key 与下标', () => {
    expect(selectStringList(json, "$.list[*]['id']")).toEqual(['987', '1001']);
    expect(selectStringList(json, "$.list[*]['name']")).toEqual(['红发歌姬', '测试']);
    expect(selectFirstString(json, '$.list[0].name')).toBe('红发歌姬');
    expect(selectFirstString(json, '$.list[9].name')).toBeNull();
  });

  it('支持 $[*] 与多 key 取值', () => {
    const arr = [{ url: '/a', title: 'A' }];
    expect(selectStringList(arr, '$[*]')).toEqual(['/a']);
    expect(evaluateJsonPath(arr, '$[*].url')).toEqual(['/a']);
  });

  it('非法路径返回空', () => {
    expect(evaluateJsonPath(json, 'invalid')).toEqual([]);
  });
});

describe('template', () => {
  it('按 URL 片段 / JSON 字符串 / 原样代入', () => {
    expect(substituteTemplate('https://x.com?q={keyword}', { keyword: 'a b' }, 'url')).toBe(
      'https://x.com?q=a%20b',
    );
    expect(substituteTemplate('{"q":"{keyword}"}', { keyword: 'a"b' }, 'json')).toBe(
      '{"q":"a\\"b"}',
    );
    expect(substituteTemplate('/anime/{id}', { id: 'abc' }, 'none')).toBe('/anime/abc');
    expect(substituteTemplate('{unknown}', {}, 'none')).toBe('{unknown}');
  });

  it('从页面地址还原变量', () => {
    expect(
      extractTemplateVariables('https://www.aniwatch.top/anime/{id}', 'https://www.aniwatch.top/anime/123'),
    ).toEqual({ id: '123' });
    expect(extractTemplateVariables('/anime/{id}', '/other/123')).toBeNull();
  });

  it('解析请求头行', () => {
    expect(parseHeaderLines('Cookie: a=b\nReferer: https://x.com/\nbadline')).toEqual([
      ['Cookie', 'a=b'],
      ['Referer', 'https://x.com/'],
    ]);
  });
});

describe('regex', () => {
  it('支持 Kotlin 内联标志 (?i)', () => {
    const regex = compileRegex('(?i)(?:^|[?&]url=)(?<v>https?://[^?#\\s]+?\\.(?:m3u8|mp4))', 'i');
    expect(regex).not.toBeNull();
    const match = regex!.exec('https://a.com/?url=https://cdn.com/v.mp4&x=1');
    expect(match?.groups?.v).toBe('https://cdn.com/v.mp4');
  });

  it('findNamedGroupOrText 匹配失败返回 null，匹配成功无分组返回原文', () => {
    const regex = compileRegex('线路B')!;
    expect(findNamedGroupOrText(regex, '线路A', 'ch')).toBeNull();
    expect(findNamedGroupOrText(regex, '线路B', 'ch')).toBe('线路B');
    const withGroup = compileRegex('^(?<ch>.+?)(\\d+)?$')!;
    expect(findNamedGroupOrText(withGroup, '线路1', 'ch')).toBe('线路');
  });
});
