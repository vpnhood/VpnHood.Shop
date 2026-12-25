#!/usr/bin/env node
/**
 * Serves the built shop (dist/) as any static host should: every unknown path answers index.html, and every answer
 * carries the security headers the README names. Plain Node, nothing to install.
 *
 *   npm run build && node tools/serve.mjs        the shop on http://localhost:4310
 *   PREVIEW_PARENTS=http://localhost:5292 node tools/serve.mjs
 *                                                the same files as a preview, which only that page may frame
 *
 * It is for a look at the real build and for the browser walk, not for production: put the files on a static host.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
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

/**
 * What a host of a preview sends instead: the pages that may frame it are named, and nobody else may. A preview is no
 * shop: it shows what the page that frames it says, and nobody buys or signs in there (README.md, "A preview").
 */
export function previewHeaders(parents) {
  const { 'X-Frame-Options': _, ...headers } = SECURITY_HEADERS;
  return { ...headers, 'Content-Security-Policy': `frame-ancestors ${parents.join(' ')}` };
}

/**
 * A shop's design as its page carries it (README.md, "A shop's design"): data that no browser runs, with nothing in it
 * that could end the block early. A page with it asks for no `shop.design.json`.
 */
export const designBlock = (design) =>
  `<script type="application/json" id="shop-design">${JSON.stringify(design).replace(/</g, '\\u003c')}</script>`;

/** What the page's tag says of the looks that it has, before any style has come: as the source and as the build write it. */
const SCHEME = 'name="color-scheme" content="light dark"';

/**
 * A page with a design written into it, as a service does that keeps its shops' designs: the design as data, its
 * choices that the styles read as attributes of the root, and, for a shop that keeps to light or to dark, that look in
 * the tag that tells the browser before a style has come. `schema` is the build's own list (`design/schema.json`).
 * Each piece is put in by a function: a text of a design may hold `$'` and the like, which a plain replacement reads as
 * "the rest of the page".
 */
export function writeDesign(page, design, schema) {
  const settings = schema.groups.flatMap((group) => group.settings).filter((setting) => setting.kind === 'choice');
  const chosen = (setting) => {
    const value = design?.settings?.[setting.id];
    return setting.options.includes(value) ? value : setting.default;
  };
  const attributes = settings
    .filter((setting) => setting.attribute && chosen(setting) !== setting.default)
    .map((setting) => `${setting.attribute}="${chosen(setting)}" `)
    .join('');
  const scheme = settings.filter((setting) => setting.scheme).map(chosen)[0];
  const written = page.replace('<html ', () => `<html ${attributes}`).replace('</head>', () => `  ${designBlock(design)}\n  </head>`);
  return scheme === 'light' || scheme === 'dark' ? written.replace(SCHEME, () => `name="color-scheme" content="${scheme}"`) : written;
}

/** A file the build named by its content can be kept for good; every other one is asked for again each time. */
const isHashed = (path) => /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(path);

/**
 * Starts the static server.
 * @param {{ port?: number, root?: string, preview?: { parents: string[] }, design?: object }} [options] `preview` serves
 * the files as a preview: its `shop.config.json` names the pages that may frame it, by their origins. `design` is written
 * into the page, as a service does that keeps its shops' designs.
 */
export async function startStatic(options = {}) {
  const port = options.port ?? DEFAULT_PORT;
  const root = resolve(options.root ?? fileURLToPath(new URL('../dist', import.meta.url)));
  if (!existsSync(join(root, 'index.html'))) throw new Error(`No build in ${root}: run "npm run build" first.`);

  const headers = options.preview ? previewHeaders(options.preview.parents) : SECURITY_HEADERS;
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    if (options.preview && path === '/shop.config.json') {
      res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-cache', ...headers });
      res.end(JSON.stringify({ preview: options.preview }));
      return;
    }
    let file = normalize(join(root, path));
    // never a file from outside the build
    if (!file.startsWith(root + sep) && file !== root) file = root;
    let status = 200;
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (extname(path)) {
        // a missing file stays missing: a wrong script must not come back as the page
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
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
      ...headers,
    });
    if (status !== 200 || req.method === 'HEAD') res.end();
    else if (options.design && file === join(root, 'index.html'))
      res.end(writeDesign(readFileSync(file, 'utf8'), options.design, JSON.parse(readFileSync(join(root, 'design/schema.json'), 'utf8'))));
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
    const parents = (process.env.PREVIEW_PARENTS ?? '').split(/[\s,]+/).filter(Boolean);
    const shop = await startStatic({
      port: Number(process.env.PORT ?? DEFAULT_PORT),
      ...(parents.length > 0 ? { preview: { parents } } : {}),
    });
    console.log(
      parents.length > 0 ? `The built shop is a preview on ${shop.url}, for ${parents.join(', ')}` : `The built shop is on ${shop.url}`,
    );
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? 'The port is in use: is the shop running already?' : error.message);
    process.exit(1);
  }
}
