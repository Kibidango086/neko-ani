/**
 * 正则兼容层：Animeko 配置使用 Kotlin/Java 正则语法，部分写法与 JavaScript 不同。
 * - `(?i)` / `(?s)` / `(?m)` 内联标志需要转换为 JS flags
 * - `(?P<name>...)` 转为 JS 的 `(?<name>...)`
 */
export interface CompiledPattern {
  regex: RegExp;
  source: string;
  flags: string;
}

export function sanitizeRegexPattern(
  pattern: string,
  extraFlags = '',
): CompiledPattern | null {
  if (!pattern) return null;

  let source = pattern;
  const flagSet = new Set<string>();
  for (const ch of extraFlags) {
    if (ch === 'i' || ch === 'm' || ch === 's') flagSet.add(ch);
  }

  // 内联标志组，例如 (?i)、(?is)。只处理独立的标志组。
  source = source.replace(/\(\?([ims]+)\)/g, (_match, flags: string) => {
    for (const ch of flags) {
      if (ch === 'i' || ch === 'm' || ch === 's') flagSet.add(ch);
    }
    return '';
  });

  // Python 风格的命名分组
  source = source.replace(/\(\?P<([A-Za-z_][A-Za-z0-9_]*)>/g, '(?<$1>');

  // Kotlin 支持 \Q...\E 字面量，这里转义为 JS 字面量
  source = source.replace(/\\Q([\s\S]*?)\\E/g, (_match, literal: string) =>
    literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );

  const flags = Array.from(flagSet).join('');
  try {
    const regex = new RegExp(source, flags);
    return { source, flags, regex };
  } catch {
    return null;
  }
}

export function compileRegex(pattern: string | undefined, extraFlags = ''): RegExp | null {
  if (!pattern) return null;
  return sanitizeRegexPattern(pattern, extraFlags)?.regex ?? null;
}

/**
 * 取命名分组（默认 v），否则取第一个捕获组，最后退回完整匹配。
 */
export function extractRegexValue(
  regex: RegExp,
  text: string,
  preferredGroups: string[] = ['v'],
): string | null {
  const match = regex.exec(text);
  if (!match) return null;
  for (const group of preferredGroups) {
    const value = match.groups?.[group];
    if (value !== undefined && value !== '') return value;
  }
  if (match[1] !== undefined && match[1] !== '') return match[1];
  return match[0] ?? null;
}

/**
 * 等价于 Animeko 的 `findGroupOrFullText`：正则不匹配返回 null；
 * 匹配时优先取命名分组，否则返回原始完整文本。
 */
export function findNamedGroupOrText(
  regex: RegExp,
  text: string,
  groupName: string,
): string | null {
  const match = regex.exec(text);
  if (!match) return null;
  const value = match.groups?.[groupName];
  return value !== undefined && value !== '' ? value : text;
}
