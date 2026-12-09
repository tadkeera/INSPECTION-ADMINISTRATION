import { readFile, writeFile } from 'node:fs/promises';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('dist');
const swPath = path.join(root, 'sw.js');
const html = await readFile(path.join(root, 'index.html'), 'utf8');
const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const baseRelative = basePath.replace(/^\/+/, '');

function underBase(value) {
  const clean = value.split(/[?#]/, 1)[0].replace(/^\/+/, '');
  const relative = baseRelative && clean.startsWith(baseRelative) ? clean.slice(baseRelative.length) : clean;
  return `${basePath}${relative}`;
}

const assetPaths = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((value) => value.startsWith('/'));
const publicFiles = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/fonts/Cairo-OFL-1.1.txt'];
const files = [...new Set([
  basePath,
  underBase('/index.html'),
  ...assetPaths.map(underBase),
  ...publicFiles.map(underBase),
])];
const all = await readdir(root, { recursive: true });
for (const file of all) {
  if (file.startsWith('assets/') && /\.(js|css|woff2?|png|svg)$/.test(file)) files.push(underBase(file));
}
const manifest = JSON.stringify([...new Set(files)]);
let sw = await readFile(swPath, 'utf8');
sw = sw.replace('/* __APP_BASE__ */', `self.__APP_BASE__ = ${JSON.stringify(basePath)};`);
sw = sw.replace('/* __PRECACHE_MANIFEST__ */', `self.__PRECACHE_MANIFEST__ = ${manifest};`);
await writeFile(swPath, sw);
console.log(`Injected ${new Set(files).size} local PWA resources (base ${basePath}) into dist/sw.js`);
