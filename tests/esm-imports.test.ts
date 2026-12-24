import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectTsFiles(full));
    else if (full.endsWith('.ts')) out.push(full);
  }
  return out;
}

/**
 * Vercel 会逐个编译 Serverless Function 依赖的 TS 文件并以 Node ESM 运行，
 * 相对导入缺少 .js 扩展名会在运行时抛 ERR_MODULE_NOT_FOUND。
 */
describe('Node ESM 相对导入', () => {
  it('api 与 src/shared 中的相对导入必须带 .js 扩展名', () => {
    const files = [
      ...collectTsFiles(path.join(root, 'api')),
      ...collectTsFiles(path.join(root, 'src/shared')),
    ];
    const violations: string[] = [];
    const importRe = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g;

    for (const file of files) {
      const source = readFileSync(file, 'utf-8');
      let match: RegExpExecArray | null;
      while ((match = importRe.exec(source)) !== null) {
        const specifier = match[1];
        if (!specifier.endsWith('.js') && !specifier.endsWith('.json')) {
          violations.push(`${path.relative(root, file)} -> ${specifier}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
