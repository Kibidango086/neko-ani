import { afterEach, describe, expect, it, vi } from 'vitest';
import { TTLCache, type CacheStorage } from '../src/shared/cache';

class MemoryStorage implements CacheStorage {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  get length(): number {
    return this.map.size;
  }
  keys(): string[] {
    return Array.from(this.map.keys());
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('TTLCache', () => {
  it('内存缓存按 TTL 过期', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
    const cache = new TTLCache({ storage: null });
    cache.set('a', { value: 1 }, 1000);
    expect(cache.get<{ value: number }>('a')).toEqual({ value: 1 });
    vi.advanceTimersByTime(1001);
    expect(cache.get('a')).toBeUndefined();
  });

  it('持久化缓存可读取并支持 deletePrefix', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
    const storage = new MemoryStorage();
    const cache = new TTLCache({ prefix: 'test:', storage });
    cache.set('user:1', 'a', 60_000);
    cache.set('user:2', 'b', 60_000);
    cache.set('other', 'c', 60_000);
    expect(storage.getItem('test:user:1')).toBeTruthy();

    // 新建实例模拟刷新页面后从存储读取
    const cache2 = new TTLCache({ prefix: 'test:', storage });
    expect(cache2.get('user:1')).toBe('a');
    cache2.deletePrefix('user:');
    expect(cache2.get('user:1')).toBeUndefined();
    expect(cache2.get('other')).toBe('c');
    expect(storage.keys()).toEqual(['test:other']);
  });

  it('过期项不会被返回并从存储清理', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
    const storage = new MemoryStorage();
    const cache = new TTLCache({ prefix: 'test:', storage });
    cache.set('a', 1, 500);
    vi.advanceTimersByTime(600);
    expect(cache.get('a')).toBeUndefined();
    expect(storage.getItem('test:a')).toBeNull();
  });

  it('clear 只清理自己的前缀', () => {
    const storage = new MemoryStorage();
    storage.setItem('other', 'keep');
    const cache = new TTLCache({ prefix: 'test:', storage });
    cache.set('a', 1, 1000);
    cache.clear();
    expect(storage.getItem('test:a')).toBeNull();
    expect(storage.getItem('other')).toBe('keep');
  });

  it('内存缓存按 LRU 限制条目数', () => {
    const cache = new TTLCache({ storage: null, maxMemoryEntries: 2 });
    cache.set('a', 1, 1000);
    cache.set('b', 2, 1000);
    cache.get('a');
    cache.set('c', 3, 1000);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
  });
});
