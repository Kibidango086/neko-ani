import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readUserscriptVersion() {
  const source = readFileSync(path.join(root, 'src/shared/version.ts'), 'utf-8');
  const match = source.match(/USERSCRIPT_VERSION\s*=\s*['"]([^'"]+)['"]/);
  if (!match) throw new Error('无法从 src/shared/version.ts 读取 USERSCRIPT_VERSION');
  return match[1];
}

const version = readUserscriptVersion();

const banner = `// ==UserScript==
// @name         Neko-Ani Video Helper
// @namespace    https://github.com/neko-stream/neko-ani
// @version      ${version}
// @description  Neko-Ani CORS 桥接：抓取片源页面与视频流
// @author       Neko-Ani
// @match        *://neko-ani.kibidango.top/*
// @match        *://neko-ani.vercel.app/*
// @match        *://localhost/*
// @match        *://127.0.0.1/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @run-at       document-start
// @connect      *
// ==/UserScript==
`;

const result = await build({
  entryPoints: [path.join(root, 'src/userscript/main.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  minify: false,
  legalComments: 'none',
  charset: 'utf8',
  banner: { js: banner },
});

const output = result.outputFiles?.[0]?.text;
if (!output) throw new Error('esbuild 未生成 userscript 输出');

const rootOutput = path.join(root, 'neko-helper.user.js');
writeFileSync(rootOutput, output, 'utf-8');

const generatedDir = path.join(root, 'api/_generated');
mkdirSync(generatedDir, { recursive: true });
const generatedModule = `// 此文件由 scripts/build-userscript.mjs 自动生成，请勿手动编辑。
export const USERSCRIPT_SOURCE = ${JSON.stringify(output)};
`;
writeFileSync(path.join(generatedDir, 'userscript.ts'), generatedModule, 'utf-8');

console.log(`✓ Built neko-helper.user.js v${version} (${output.length} bytes)`);
