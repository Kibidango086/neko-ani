import { describe, expect, it } from 'vitest';
import { compareVersions, isVersionAtLeast } from '../src/shared/version';
import { mapLimit, mapLimitSettled, retry } from '../src/shared/async';

describe('version', () => {
  it('比较版本号', () => {
    expect(compareVersions('3.0', '2.1')).toBe(1);
    expect(compareVersions('2.1', '2.1')).toBe(0);
    expect(compareVersions('2.0', '2.1')).toBe(-1);
    expect(compareVersions('2.1.1', '2.1')).toBe(1);
    expect(compareVersions('v3.0', '3')).toBe(0);
    expect(isVersionAtLeast('3.0', '3.0')).toBe(true);
    expect(isVersionAtLeast('2.9', '3.0')).toBe(false);
  });
});

describe('async helpers', () => {
  it('mapLimit 保持顺序且限制并发', async () => {
    let running = 0;
    let peak = 0;
    const result = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return n * 2;
    });
    expect(result).toEqual([2, 4, 6, 8, 10]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('mapLimitSettled 收集成功与失败', async () => {
    const result = await mapLimitSettled([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error('boom');
      return n;
    });
    expect(result[0]).toEqual({ ok: true, value: 1 });
    expect(result[1].ok).toBe(false);
    expect(result[2]).toEqual({ ok: true, value: 3 });
  });

  it('retry 在失败后重试成功', async () => {
    let attempts = 0;
    const value = await retry(
      async () => {
        attempts++;
        if (attempts < 3) throw new Error('fail');
        return 'ok';
      },
      { retries: 2, baseDelayMs: 1 },
    );
    expect(value).toBe('ok');
    expect(attempts).toBe(3);
  });
});
