/**
 * 极简 JSONPath 求值器，覆盖 Animeko 订阅里常见的写法：
 * - `$.a.b` / `$.a['b']` / `$['a']`
 * - `$[*]`、`$.list[*]`、`$[*]['url', 'link']`
 * - `$[0]`、`$.a[1].b`
 * - `$..key` 递归下降
 */

type Token =
  | { type: 'prop'; name: string }
  | { type: 'keys'; names: string[] }
  | { type: 'wildcard' }
  | { type: 'index'; index: number }
  | { type: 'recursive'; name: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseQuotedKeys(content: string): string[] | null {
  const keys: string[] = [];
  let i = 0;
  while (i < content.length) {
    while (i < content.length && /[\s,]/.test(content[i])) i++;
    if (i >= content.length) break;
    const quote = content[i];
    if (quote !== "'" && quote !== '"') return null;
    i++;
    let key = '';
    while (i < content.length && content[i] !== quote) {
      if (content[i] === '\\' && i + 1 < content.length) {
        i++;
        key += content[i];
      } else {
        key += content[i];
      }
      i++;
    }
    if (i >= content.length) return null;
    i++; // closing quote
    keys.push(key);
  }
  return keys.length > 0 ? keys : null;
}

function parseTokens(path: string): Token[] | null {
  let i = 0;
  const tokens: Token[] = [];
  if (path[i] === '$') i++;

  while (i < path.length) {
    const ch = path[i];
    if (ch === '.') {
      if (path[i + 1] === '.') {
        i += 2;
        if (path[i] === '*') {
          tokens.push({ type: 'recursive', name: '*' });
          i++;
          continue;
        }
        let name = '';
        while (i < path.length && /[A-Za-z0-9_$-]/.test(path[i])) name += path[i++];
        if (!name) return null;
        tokens.push({ type: 'recursive', name });
        continue;
      }
      i++;
      if (path[i] === '*') {
        tokens.push({ type: 'wildcard' });
        i++;
        continue;
      }
      let name = '';
      while (i < path.length && /[A-Za-z0-9_$-]/.test(path[i])) name += path[i++];
      if (!name) return null;
      tokens.push({ type: 'prop', name });
      continue;
    }

    if (ch === '[') {
      let end = i + 1;
      let quote: string | null = null;
      for (; end < path.length; end++) {
        const c = path[end];
        if (quote) {
          if (c === '\\') {
            end++;
          } else if (c === quote) {
            quote = null;
          }
        } else if (c === "'" || c === '"') {
          quote = c;
        } else if (c === ']') {
          break;
        }
      }
      if (end >= path.length) return null;
      const content = path.slice(i + 1, end).trim();
      i = end + 1;

      if (content === '*') {
        tokens.push({ type: 'wildcard' });
      } else if (/^-?\d+$/.test(content)) {
        tokens.push({ type: 'index', index: Number(content) });
      } else {
        const keys = parseQuotedKeys(content);
        if (!keys) return null;
        tokens.push(keys.length === 1 ? { type: 'prop', name: keys[0] } : { type: 'keys', names: keys });
      }
      continue;
    }

    return null;
  }

  return tokens;
}

function collectRecursive(value: unknown, name: string, out: unknown[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectRecursive(item, name, out);
    return;
  }
  if (!isRecord(value)) return;
  if (name === '*') {
    for (const item of Object.values(value)) {
      out.push(item);
      collectRecursive(item, name, out);
    }
    return;
  }
  if (Object.prototype.hasOwnProperty.call(value, name)) out.push(value[name]);
  for (const item of Object.values(value)) collectRecursive(item, name, out);
}

export function evaluateJsonPath(root: unknown, path: string): unknown[] {
  const tokens = parseTokens(path.trim());
  if (!tokens) return [];

  let current: unknown[] = [root];
  for (const token of tokens) {
    const next: unknown[] = [];
    for (const value of current) {
      switch (token.type) {
        case 'prop':
          if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, token.name)) {
            next.push(value[token.name]);
          }
          break;
        case 'keys':
          if (isRecord(value)) {
            for (const key of token.names) {
              if (Object.prototype.hasOwnProperty.call(value, key)) next.push(value[key]);
            }
          }
          break;
        case 'wildcard':
          if (Array.isArray(value)) next.push(...value);
          else if (isRecord(value)) next.push(...Object.values(value));
          break;
        case 'index':
          if (Array.isArray(value)) {
            const idx = token.index < 0 ? value.length + token.index : token.index;
            if (idx >= 0 && idx < value.length) next.push(value[idx]);
          }
          break;
        case 'recursive':
          collectRecursive(value, token.name, next);
          break;
      }
    }
    current = next;
  }
  return current;
}

/** 把 JSONPath 结果压成单个字符串（数组/对象取第一个值），对应 Animeko 的 getSingleStringValueOrNull。 */
export function toSingleString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const s = toSingleString(item);
      if (s !== null && s !== '') return s;
    }
    return null;
  }
  if (isRecord(value)) {
    for (const item of Object.values(value)) {
      const s = toSingleString(item);
      if (s !== null && s !== '') return s;
    }
  }
  return null;
}

export function selectStringList(root: unknown, path: string): string[] {
  return evaluateJsonPath(root, path)
    .map(toSingleString)
    .filter((s): s is string => s !== null && s.trim() !== '')
    .map((s) => s.trim());
}

export function selectFirstString(root: unknown, path: string): string | null {
  const values = evaluateJsonPath(root, path);
  for (const value of values) {
    const s = toSingleString(value);
    if (s !== null && s.trim() !== '') return s.trim();
  }
  return null;
}
