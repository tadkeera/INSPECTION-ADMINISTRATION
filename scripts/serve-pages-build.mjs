import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..', 'dist');
const requestedBase = process.env.BASE_PATH?.trim() || '/';
const basePath = requestedBase === '/' ? '/' : `/${requestedBase.replace(/^\/+|\/+$/g, '')}/`;
const port = Number(process.env.PORT || 4174);

const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

function send(response, status, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(body);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || '127.0.0.1'}`);
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { send(response, 400, 'Bad URL'); return; }

  const baseWithoutTrailingSlash = basePath === '/' ? '/' : basePath.slice(0, -1);
  if (basePath !== '/' && pathname === baseWithoutTrailingSlash) {
    response.writeHead(308, { Location: basePath });
    response.end();
    return;
  }
  if (!pathname.startsWith(basePath)) { send(response, 404, 'Not found'); return; }

  const relativePath = pathname.slice(basePath.length).replace(/^\/+/, '');
  let target = path.resolve(root, relativePath || 'index.html');
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) { send(response, 400, 'Invalid path'); return; }

  try {
    const info = await stat(target);
    if (info.isDirectory()) target = path.join(target, 'index.html');
    const body = await readFile(target);
    send(response, 200, body, types.get(path.extname(target)) || 'application/octet-stream');
  } catch (error) {
    if (request.headers.accept?.includes('text/html') && !path.extname(relativePath)) {
      try {
        send(response, 200, await readFile(path.join(root, 'index.html')), 'text/html; charset=utf-8');
        return;
      } catch { /* handled below */ }
    }
    send(response, 404, 'Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving dist under ${basePath} at http://127.0.0.1:${port}${basePath}`);
});
