import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wtDir = path.join(root, 'node_modules/webtorrent/dist');
const publicDir = path.join(root, 'public');
const vendorDir = path.join(publicDir, 'vendor');

mkdirSync(vendorDir, { recursive: true });

const files = [
  ['webtorrent.min.js', path.join(vendorDir, 'webtorrent.min.js')],
  ['sw.min.js', path.join(publicDir, 'sw.min.js')],
];

for (const [from, to] of files) {
  const src = path.join(wtDir, from);
  if (!existsSync(src)) throw new Error(`找不到 webtorrent 文件：${src}`);
  copyFileSync(src, to);
}

console.log('✓ Copied WebTorrent browser bundle to public/vendor and public/sw.min.js');
