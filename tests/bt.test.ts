import { describe, expect, it } from 'vitest';
import { buildMagnet, parseRssItems } from '../api/_lib/bt';

const MIKAN_RSS = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel>
<item><guid isPermaLink="false">测试番剧 第01集</guid>
<link>https://mikanani.me/Home/Episode/8e4e8471b226e311eb7b3b77476eec7834052dbd</link>
<title>测试番剧 第01集 [1080p]</title>
<description><![CDATA[测试番剧 第01集 [1080p][1.2GB]]]></description>
<enclosure type="application/x-bittorrent" length="1288490188" url="https://mikanani.me/Download/20261017/8e4e8471b226e311eb7b3b77476eec7834052dbd.torrent" />
<pubDate>2026-10-17T23:42:00</pubDate></item>
</channel></rss>`;

const DMHY_RSS = `<rss version="2.0"><channel>
<item>
<title><![CDATA[测试番剧 第02集 [1080p]]]></title>
<link>http://share.dmhy.org/topics/view/729092_test.html</link>
<pubDate>Sat, 17 Oct 2026 23:42:42 +0800</pubDate>
<description><![CDATA[<p>测试番剧 第02集</p>]]></description>
<enclosure url="magnet:?xt=urn:btih:RZHII4NSE3RRD233HN3UO3XMPA2AKLN5&amp;dn=&amp;tr=http%3A%2F%2Ftracker.opentrackr.org%3A1337%2Fannounce" type="application/x-bittorrent" />
</item></channel></rss>`;

describe('BT RSS 解析', () => {
  it('解析蜜柑计划 RSS 并从种子地址构造 magnet', () => {
    const items = parseRssItems(MIKAN_RSS, 'mikan');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      source: 'mikan',
      title: '测试番剧 第01集 [1080p]',
      sizeBytes: 1288490188,
    });
    expect(items[0].magnet).toContain('xt=urn:btih:8e4e8471b226e311eb7b3b77476eec7834052dbd');
    expect(items[0].magnet).toContain('wss%3A%2F%2Ftracker.openwebtorrent.com');
    expect(items[0].torrentUrl).toContain('.torrent');
  });

  it('解析动漫花园 RSS 并保留 magnet，补充 WebTorrent tracker', () => {
    const items = parseRssItems(DMHY_RSS, 'dmhy');
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('测试番剧 第02集 [1080p]');
    expect(items[0].magnet).toContain('xt=urn:btih:RZHII4NSE3RRD233HN3UO3XMPA2AKLN5');
    expect(items[0].magnet).toContain('tr=wss%3A%2F%2Ftracker.openwebtorrent.com');
    expect(items[0].description).toBe('测试番剧 第02集');
  });

  it('跳过没有 magnet / infoHash 的条目', () => {
    const xml = `<rss><channel><item><title>无链接</title><link>https://example.com/a</link></item></channel></rss>`;
    expect(parseRssItems(xml, 'mikan')).toEqual([]);
  });

  it('buildMagnet 编码标题并去重 tracker', () => {
    const magnet = buildMagnet('abc123', '测试 番剧', ['wss://tracker.openwebtorrent.com']);
    expect(magnet).toContain('dn=%E6%B5%8B%E8%AF%95%20%E7%95%AA%E5%89%A7');
    const trackerCount = (magnet.match(/tr=wss%3A%2F%2Ftracker\.openwebtorrent\.com/g) ?? []).length;
    expect(trackerCount).toBe(1);
  });
});
