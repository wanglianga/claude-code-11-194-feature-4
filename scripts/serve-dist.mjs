#!/usr/bin/env node
/**
 * 零依赖静态托管服务器：托管 Vite 构建产物 dist/。
 * 用法：node scripts/serve-dist.mjs [port] [root]
 * 默认 127.0.0.1:8765，根目录为 <项目>/dist。
 *
 * 验收脚本通过 startStaticServer() 编程式启动；也可直接 `npm run serve:dist`。
 */
import { createServer } from 'node:http';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const DEFAULT_DIST = resolve(PROJECT_ROOT, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function safeJoin(root, urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  // 统一为绝对根，避免 "./dist" 这类相对根导致路径前缀比较失真。
  const absoluteRoot = resolve(root);
  const target = normalize(join(absoluteRoot, decoded));
  if (target !== absoluteRoot && !target.startsWith(absoluteRoot + sep)) return null;
  return target;
}

/**
 * URL 路径 -> 磁盘文件，保持相对基址构建（base: './'）在子目录 / 嵌套页可用：
 *  - /            -> <root>/index.html
 *  - /export/     -> <root>/export/index.html（目录自动补 index.html）
 *  - /export      -> 302 到 /export/（保留查询参数）
 *  - 未知且无扩展名 -> SPA 回退 <root>/index.html
 */
function resolveRequest(root, url) {
  const raw = url.split('?')[0];
  const requestedPath = decodeURIComponent(raw);
  const filePath = safeJoin(root, url);
  if (!filePath) return { status: 403 };
  return { filePath, requestedPath };
}

export function startStaticServer({
  port = 8765,
  host = '127.0.0.1',
  root: rootOption = DEFAULT_DIST,
  quiet = false,
} = {}) {
  const root = resolve(rootOption);
  const server = createServer(async (req, res) => {
    try {
      const url = req.url ?? '/';
      const resolved = resolveRequest(root, url);
      if (resolved.status === 403) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const { requestedPath } = resolved;
      let filePath = resolved.filePath;
      let info = await stat(filePath).catch(() => null);

      if (info?.isDirectory()) {
        // 目录：跳到其中的 index.html（并用斜杠结尾形式托管）。
        if (!requestedPath.endsWith('/')) {
          const query = url.includes('?') ? url.slice(url.indexOf('?')) : '';
          res.writeHead(302, { Location: `${requestedPath}/${query}` });
          res.end();
          return;
        }
        filePath = join(filePath, 'index.html');
        info = await stat(filePath).catch(() => null);
      } else if (!info && !requestedPath.split('/').pop()?.includes('.')) {
        // 无扩展名的“目录式”路径（如 /export）：若存在同名目录，回退到其 index.html。
        const candidate = join(filePath, 'index.html');
        const candidateInfo = await stat(candidate).catch(() => null);
        if (candidateInfo?.isFile()) {
          filePath = candidate;
          info = candidateInfo;
        }
      }

      if (!info) {
        // 静态单页回退（本应用无前端路由，回退仅为健壮性）：
        // 仅对“无扩展名”的导航路径回退到根 index.html，缺失的静态资源仍返回 404。
        const looksLikeAsset = Boolean(requestedPath.split('/').pop()?.includes('.'));
        if (!looksLikeAsset) {
          filePath = join(root, 'index.html');
          info = await stat(filePath).catch(() => null);
        }
      }

      if (!info || !info.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        // .bin 为不可变的样布记录；带哈希的构建资源可长期缓存。
        'Cache-Control': ext === '.bin' ? 'public, max-age=3600' : 'no-cache',
      };
      res.writeHead(200, headers);
      createReadStream(filePath).on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end('Internal Server Error');
      }).pipe(res);
    } catch (error) {
      if (!res.headersSent) res.writeHead(500);
      res.end(`Server error: ${String(error)}`);
    }
  });

  return new Promise((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      if (!quiet) {
        console.log(`[serve-dist] 托管 ${root} -> http://${host}:${actualPort}/`);
      }
      resolvePromise({ server, port: actualPort, url: `http://${host}:${actualPort}/` });
    });
  });
}

// 直接运行时启动。
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 8765);
  const root = process.argv[3] ? resolve(process.argv[3]) : DEFAULT_DIST;
  startStaticServer({ port, root }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
