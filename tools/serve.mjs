#!/usr/bin/env node
/**
 * Serves the built shop (dist/) as any static host should: every unknown path answers index.html, and every answer
 * carries the security headers the README names. Plain Node, nothing to install.
 *
 *   npm run build && node tools/serve.mjs        the shop on http://localhost:4310
 *
 * It is for a look at the real build and for the browser walk, not for production: put the files on a static host.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_PORT = 4310;

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
};

/** What a host of the shop sends with every answer. The page's own policy (index.html) does the rest. */
export const SECURITY_HEADERS = {
  // nobody may show the shop inside a frame of theirs: a pay button must not be clicked through a disguise
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=()',
};

/** A file the build named by its content can be kept for good; every other one is asked for again each time. */
const isHashed = (path) => /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(path);

/**
 * Starts the static server.
 * @param {{ port?: number, root?: string }} [options]
 */
export async function startStatic(options = {}) {
  const port = options.port ?? DEFAULT_PORT;
  const root = resolve(options.root ?? fileURLToPath(new URL('../dist', import.meta.url)));
  if (!existsSync(join(root, 'index.html'))) throw new Error(`No build in ${root}: run "npm run build" first.`);

  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    let file = normalize(join(root, path));
    // never a file from outside the build
    if (!file.startsWith(root + sep) && file !== root) file = root;
    let status = 200;
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (extname(path)) {
        // a missing file stays missing: a wrong script must not come back as the page
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
        res.end('Not found');
        return;
      }
      // every other path is a page of the shop: the app reads the address itself
      file = join(root, 'index.html');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') status = 405;
    res.writeHead(status, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': isHashed(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...SECURITY_HEADERS,
    });
    if (status !== 200 || req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
  });

  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, done);
  });

  return {
    url: `http://localhost:${port}`,
    close: () =>
      new Promise((done) => {
        server.close(done);
        server.closeAllConnections();
      }),
  };
}

// Run as a program: `node tools/serve.mjs`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const shop = await startStatic({ port: Number(process.env.PORT ?? DEFAULT_PORT) });
    console.log(`The built shop is on ${shop.url}`);
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? 'The port is in use: is the shop running already?' : error.message);
    process.exit(1);
  }
}
