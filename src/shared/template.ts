/** Animeko json-api 数据源中的 `{var}` 模板与请求头解析。 */

export type TemplateEscaping = 'none' | 'url' | 'json';

const VARIABLE_RE = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

function escapeJsonString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .replace(/\u0008/g, '\\b')
    .replace(/\f/g, '\\f');
}

export function substituteTemplate(
  template: string,
  variables: Record<string, string>,
  escaping: TemplateEscaping,
): string {
  if (!template.includes('{')) return template;
  return template.replace(VARIABLE_RE, (full, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, name)) return full;
    const value = variables[name];
    if (escaping === 'url') return encodeURIComponent(value);
    if (escaping === 'json') return escapeJsonString(value);
    return value;
  });
}

export function templateVariableNames(template: string): string[] {
  const names: string[] = [];
  for (const match of template.matchAll(VARIABLE_RE)) {
    if (!names.includes(match[1])) names.push(match[1]);
  }
  return names;
}

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 从按模板生成的文本中还原变量值（对应 JsonApiTemplate.extract）。 */
export function extractTemplateVariables(
  template: string,
  text: string,
): Record<string, string> | null {
  const names: string[] = [];
  let pattern = '^';
  let last = 0;
  for (const match of template.matchAll(VARIABLE_RE)) {
    const index = match.index ?? 0;
    pattern += escapeRegexLiteral(template.slice(last, index));
    pattern += '([\\s\\S]+?)';
    names.push(match[1]);
    last = index + match[0].length;
  }
  pattern += escapeRegexLiteral(template.slice(last)) + '$';

  if (names.length === 0) return text === template ? {} : null;
  let regex: RegExp;
  try {
    regex = new RegExp(pattern);
  } catch {
    return null;
  }
  const match = regex.exec(text);
  if (!match) return null;
  const result: Record<string, string> = {};
  for (let i = 0; i < names.length; i++) {
    const value = match[i + 1];
    const name = names[i];
    if (result[name] !== undefined && result[name] !== value) return null;
    result[name] = value;
  }
  return result;
}

/** 解析 `Name: Value` 形式的请求头（每行一个）。 */
export function parseHeaderLines(text: string | undefined): Array<[string, string]> {
  if (!text) return [];
  const headers: Array<[string, string]> = [];
  for (const line of text.split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index <= 0) continue;
    const name = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    if (name) headers.push([name, value]);
  }
  return headers;
}

export function isAbsoluteHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function resolveAgainstBase(url: string, baseUrl: string): string | null {
  if (isAbsoluteHttpUrl(url)) return url;
  if (!baseUrl) return null;
  try {
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const resolved = new URL(url, base);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : null;
  } catch {
    return null;
  }
}
