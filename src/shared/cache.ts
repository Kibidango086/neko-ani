interface StoredEntry<T> {
  v: T;
  /** 过期时间戳（毫秒） */
  e: number;
}

export interface CacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface TTLCacheOptions {
  prefix?: string;
  /** 传 null 表示只使用内存缓存 */
  storage?: CacheStorage | null;
  maxMemoryEntries?: number;
}

const defaultStorage = (): CacheStorage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/**
 * 带 TTL 的两级缓存：内存 LRU + 可选 localStorage 持久化。
 * 用于 Bangumi 数据、片源搜索结果、章节列表等。
 */
export class TTLCache {
  private readonly prefix: string;
  private readonly storage: CacheStorage | null;
  private readonly maxMemoryEntries: number;
  private readonly memory = new Map<string, StoredEntry<unknown>>();

  constructor(options: TTLCacheOptions = {}) {
    this.prefix = options.prefix ?? 'neko-ani:cache:';
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
    this.maxMemoryEntries = options.maxMemoryEntries ?? 200;
  }

  get<T>(key: string): T | undefined {
    const fullKey = this.prefix + key;
    const now = Date.now();

    const mem = this.memory.get(fullKey) as StoredEntry<T> | undefined;
    if (mem) {
      if (mem.e > now) {
        // 刷新 LRU 顺序
        this.memory.delete(fullKey);
        this.memory.set(fullKey, mem);
        return mem.v;
      }
      this.memory.delete(fullKey);
    }

    if (!this.storage) return undefined;
    try {
      const raw = this.storage.getItem(fullKey);
      if (!raw) return undefined;
      const parsed = JSON.parse(raw) as StoredEntry<T>;
      if (!parsed || typeof parsed.e !== 'number' || parsed.e <= now) {
        this.storage.removeItem(fullKey);
        return undefined;
      }
      this.putMemory(fullKey, parsed);
      return parsed.v;
    } catch {
      return undefined;
    }
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (!(ttlMs > 0)) {
      this.delete(key);
      return;
    }
    const fullKey = this.prefix + key;
    const entry: StoredEntry<T> = { v: value, e: Date.now() + ttlMs };
    this.putMemory(fullKey, entry);
    if (!this.storage) return;
    try {
      this.storage.setItem(fullKey, JSON.stringify(entry));
    } catch {
      // 存储配额不足：清理已过期项后重试一次
      this.removeExpiredFromStorage();
      try {
        this.storage.setItem(fullKey, JSON.stringify(entry));
      } catch {
        /* 忽略：内存缓存仍然有效 */
      }
    }
  }

  delete(key: string): void {
    const fullKey = this.prefix + key;
    this.memory.delete(fullKey);
    try {
      this.storage?.removeItem(fullKey);
    } catch {
      /* ignore */
    }
  }

  deletePrefix(keyPrefix: string): void {
    const fullPrefix = this.prefix + keyPrefix;
    for (const k of Array.from(this.memory.keys())) {
      if (k.startsWith(fullPrefix)) this.memory.delete(k);
    }
    if (!this.storage) return;
    try {
      const keys: string[] = [];
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (k && k.startsWith(fullPrefix)) keys.push(k);
      }
      keys.forEach((k) => this.storage!.removeItem(k));
    } catch {
      /* ignore */
    }
  }

  clear(): void {
    this.memory.clear();
    if (!this.storage) return;
    try {
      const keys: string[] = [];
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (k && k.startsWith(this.prefix)) keys.push(k);
      }
      keys.forEach((k) => this.storage!.removeItem(k));
    } catch {
      /* ignore */
    }
  }

  stats(): { entries: number; bytes: number } {
    if (!this.storage) return { entries: this.memory.size, bytes: 0 };
    let entries = 0;
    let bytes = 0;
    try {
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (!k || !k.startsWith(this.prefix)) continue;
        entries++;
        bytes += (this.storage.getItem(k)?.length ?? 0) * 2;
      }
    } catch {
      /* ignore */
    }
    return { entries, bytes };
  }

  private putMemory(fullKey: string, entry: StoredEntry<unknown>): void {
    this.memory.delete(fullKey);
    this.memory.set(fullKey, entry);
    if (this.memory.size <= this.maxMemoryEntries) return;
    const oldest = this.memory.keys().next();
    if (!oldest.done) this.memory.delete(oldest.value);
  }

  private removeExpiredFromStorage(): void {
    if (!this.storage) return;
    try {
      const now = Date.now();
      const expired: string[] = [];
      for (let i = 0; i < this.storage.length; i++) {
        const k = this.storage.key(i);
        if (!k || !k.startsWith(this.prefix)) continue;
        try {
          const parsed = JSON.parse(this.storage.getItem(k) || '') as StoredEntry<unknown>;
          if (!parsed || parsed.e <= now) expired.push(k);
        } catch {
          expired.push(k);
        }
      }
      expired.forEach((k) => this.storage!.removeItem(k));
    } catch {
      /* ignore */
    }
  }
}

/** 不持久化的内存缓存（用于含 token 的请求结果，避免写入 localStorage）。 */
export const memoryCache = new TTLCache({ storage: null, maxMemoryEntries: 100 });

/** 公共数据持久化缓存。 */
export const persistentCache = new TTLCache({ prefix: 'neko-ani:cache:' });

export function clearAllCaches(): void {
  memoryCache.clear();
  persistentCache.clear();
}
