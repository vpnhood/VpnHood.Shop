#!/usr/bin/env node
/**
 * A walk through the shop in a real browser, over the mock of the API.
 *
 *   npm run build && npm run walk                 the whole walk, pictures in the system's temporary folder
 *   npm run walk -- --out ./pictures              pictures somewhere else
 *   npm run walk -- --only refused                only the steps whose name has the word
 *   npm run walk -- --no-pictures                 the checks alone
 *   npm run walk -- --port 4320                   the built shop on another port than 4310
 *   npm run walk -- --mock-port 4321              the mock on another port than 4311
 *   npm run walk -- --dev                         over a running "npm start" instead of the build (stop "npm run mock" first)
 *
 * It buys a code as a customer does (plans, the code WELCOME, sign in, pay, the code shown, My codes), has one renew by
 * itself, as is chosen on the payment page, and stops it, pays once for another and renews it by hand, goes down the
 * unhappy paths, and takes a picture of every page: light and dark, a phone's width and a desktop's, English and Persian
 * (a few test lines, tools/fixtures). It shows the shop in a design of its own (each look, always light or dark, its
 * corners and font, the plans as lines, the code's box behind a link) and as a preview in a frame. Every look at a page
 * also checks that the page is no wider than the screen, that its text reads at 4.5:1, and, in a dark system, that the
 * page is dark. An error in the browser's log that a step did not ask for fails the walk.
 *
 * It needs Playwright's own Chromium once: npx playwright install chromium
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright';
import { startMock } from './mock-api.mjs';
import { startStatic } from './serve.mjs';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const only = option('--only');
const withPictures = !args.includes('--no-pictures');
const overDevServer = args.includes('--dev');
const mockPort = option('--mock-port') ? Number(option('--mock-port')) : undefined;
const out = resolve(option('--out') ?? join(tmpdir(), 'vpnhood-shop-walk'));

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const PERSIAN_WORDS = readFileSync(here('./fixtures/fa.json'), 'utf8');
const PERSIAN_SHOP = JSON.parse(readFileSync(here('./fixtures/fa-shop.json'), 'utf8'));

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

/** Console errors a step may ask for: the browser logs every refusal of the API as a failed resource. */
const refusal = (status) => new RegExp(`status of ${status}`);

/** The file of the app's sources that was changed after `dist` was built, if any: the walk would look at pages that are gone. */
function newerThanTheBuild() {
  const page = here('../dist/index.html');
  const built = existsSync(page) ? statSync(page).mtimeMs : 0;
  return ['../src', '../public']
    .flatMap((folder) => readdirSync(here(folder), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .find((file) => statSync(file).mtimeMs > built);
}

let mock;
let shopUrl;
let browser;
const failures = [];

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function step(name, run) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) return;
  const started = Date.now();
  try {
    await run();
    console.log(`  ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (error) {
    failures.push(name);
    console.log(`  FAIL  ${name}\n        ${String(error.message).split('\n').join('\n        ')}`);
  } finally {
    // each step starts from the same mock
    mock.act('reset');
    restoreSample();
  }
}

// --- the mock's sample data, as a step may change it ------------------------------------------------------------

let sample;

function keepSample() {
  sample = structuredClone({ shop: mock.shop, codes: mock.codes });
}

function restoreSample() {
  Object.assign(mock.shop, structuredClone(sample.shop));
  Object.assign(mock.codes, structuredClone(sample.codes));
}

/** The shop's own translations, as a seller would have written them: here the test lines. */
function translateSample() {
  for (const product of mock.shop.products) {
    const words = PERSIAN_SHOP.products[product.name];
    if (words?.name) product.nameTranslations = { ...product.nameTranslations, fa: words.name };
    if (words?.description) product.descriptionTranslations = { fa: words.description };
  }
  mock.shop.launch.labelTranslations = { fa: PERSIAN_SHOP.launch };
  for (const [code, label] of Object.entries(PERSIAN_SHOP.codes)) mock.codes[code].labelTranslations = { fa: label };
}

const termOf = (productName, months) =>
  mock.shop.products.find((product) => product.name === productName).terms.find((term) => term.months === months).termId;

/** A day so many months from now, or from another time, less some days, as the shop's pages write it. */
function dayIn(months, daysBefore = 0, from = Date.now()) {
  const day = new Date(from);
  day.setUTCMonth(day.getUTCMonth() + months);
  day.setUTCDate(day.getUTCDate() - daysBefore);
  return day.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
}

// --- a visit: one browser of one visitor ---------------------------------------------------------------------------

/**
 * Opens a browser as one visitor has it: its size, its look, its language.
 * `language` is the visitor's own choice from the shop's menu, `locale` what their browser speaks first.
 * @param {{ size?: { width: number, height: number }, scheme?: 'light' | 'dark', language?: string, folder?: string, userAgent?: string, locale?: string }} [options]
 */
async function open({ size = PHONE, scheme = 'light', language = 'en', folder = '', userAgent, locale = 'en-US' } = {}) {
  const context = await browser.newContext({
    viewport: size,
    userAgent,
    // a phone's screen is this sharp: its pictures are taken at twice the size
    deviceScaleFactor: size === PHONE ? 2 : 1,
    colorScheme: scheme,
    locale,
    timezoneId: 'UTC',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  context.setDefaultTimeout(15_000);

  // counts what moved on the page after it was first drawn
  await context.addInitScript(() => {
    window.__shift = 0;
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shift += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // a browser without the measure
    }
  });

  if (language !== 'en') {
    // the visitor's own choice from the language menu, made on an earlier visit
    await context.addInitScript((code) => {
      try {
        if (!localStorage.getItem('shop.language')) localStorage.setItem('shop.language', code);
      } catch {
        // a page without storage
      }
    }, language);
  }
  await leadToTheMock(context);
  // the test lines stand in for the dictionary's Persian
  await context.route('**/dictionary/fa.json', (route) => route.fulfill({ contentType: 'application/json', body: PERSIAN_WORDS }));

  const page = await context.newPage();
  // `shows` is the look the page is to have: the system's, unless a step sets the one that its shop keeps to
  const visit = { context, page, scheme, shows: scheme, folder, log: [], elsewhere: new Set() };
  const origins = [new URL(shopUrl).origin, new URL(mock.url).origin];
  page.on('console', (message) => {
    if (message.type() === 'error') visit.log.push(`${message.text()} (${message.location().url})`);
  });
  page.on('pageerror', (error) => visit.log.push(`uncaught: ${error.message}`));
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !origins.includes(new URL(url).origin)) visit.elsewhere.add(url);
  });
  return visit;
}

/** The build's own settings name the mock's usual port: a mock on another one is named to the browser instead. */
async function leadToTheMock(context) {
  if (!mockPort) return;
  const settings = { apiUrl: mock.url, shopId: mock.shop.shopId };
  await context.route('**/shop.config.json', (route) => route.fulfill({ json: settings }));
}

/** Ends a visit. The browser's log may hold only the errors the step asked for. */
async function close(visit, { expect = [], elsewhere = [] } = {}) {
  await visit.context.close();
  const unexpected = visit.log.filter((line) => !expect.some((pattern) => pattern.test(line)));
  check(unexpected.length === 0, `The browser's log has an error:\n${unexpected.join('\n')}`);
  // the footer's links lead to example.com, but nothing may be fetched from anywhere but the shop and its API
  const fetched = [...visit.elsewhere].filter((url) => !elsewhere.some((pattern) => pattern.test(url)));
  check(fetched.length === 0, `The page asked another site for something: ${fetched.join(', ')}`);
}

/**
 * Looks at the page as it is now: no wider than the screen, its text readable, dark in a dark system. With a name,
 * a picture is taken too.
 */
async function look(visit, name) {
  const { page } = visit;
  const where = name ?? new URL(page.url()).pathname;
  await page.evaluate(() => document.fonts.ready);
  // a colour on its way from one state to the next is no colour to judge: the page is looked at once it rests
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  check(size.scroll <= size.client, `${where}: the page is wider than the screen (${size.scroll} > ${size.client})`);

  const faint = await page.evaluate(faintText);
  check(faint.length === 0, `${where}: text under 4.5:1:\n${faint.slice(0, 8).join('\n')}`);

  const path = withPictures && name ? join(out, visit.folder, `${name}.png`) : undefined;
  if (path) mkdirSync(join(out, visit.folder), { recursive: true });
  const picture = await page.screenshot({ fullPage: true, animations: 'disabled', path });
  const bright = brightShare(picture);
  if (visit.shows === 'dark') check(bright < 0.25, `${where}: ${(bright * 100).toFixed(0)}% of the page is bright, where it is to be dark`);
  else if (visit.shows !== visit.scheme)
    check(bright > 0.5, `${where}: only ${(bright * 100).toFixed(0)}% of the page is bright, where it is to be light`);
}

/**
 * Runs in the page: every text that shows, with the contrast of its colour on what is behind it. Answers the ones
 * under 4.5:1 (3:1 for large text).
 */
function faintText() {
  const parse = (text) => {
    const numbers = (text.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    if (text.startsWith('rgb')) return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    if (text.startsWith('color(srgb')) return [numbers[0] * 255, numbers[1] * 255, numbers[2] * 255, numbers[3] ?? 1];
    return null;
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  const luminance = (color) => {
    const [r, g, b] = color.slice(0, 3).map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  // what a browser draws behind a page that sets no background
  const canvas = matchMedia('(prefers-color-scheme: dark)').matches ? [18, 18, 18, 1] : [255, 255, 255, 1];
  const behind = (element) => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const written = getComputedStyle(node).backgroundColor;
      const color = parse(written);
      // a colour this check can't read must not pass as no colour at all
      if (!color) throw new Error(`A background the walk does not read: ${written}`);
      if (color[3] > 0) {
        layers.push(color);
        if (color[3] >= 1) break;
      }
    }
    return layers.reverse().reduce((under, layer) => over(layer, under), canvas);
  };
  const faded = (element) => {
    for (let node = element; node; node = node.parentElement) if (Number(getComputedStyle(node).opacity) < 1) return true;
    return false;
  };

  const faint = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!node.textContent.trim() || !element || seen.has(element)) continue;
    seen.add(element);
    // not shown, a shape that stands in for text, or a control that is switched off for the moment
    if (!element.checkVisibility({ visibilityProperty: true }) || faded(element)) continue;
    if (element.closest('.sr-only, .skeleton, [disabled], [aria-disabled="true"], noscript')) continue;
    const style = getComputedStyle(element);
    const color = parse(style.color);
    if (!color || color[3] === 0) continue;
    const background = behind(element);
    const ratio = contrast(over(color, background), background);
    const size = Number.parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      faint.push(
        `"${node.textContent.trim().slice(0, 40)}" ${ratio.toFixed(2)}:1 (${style.color} on rgb(${background.slice(0, 3).map(Math.round).join(', ')}))`,
      );
    }
  }
  return faint;
}

// --- pictures as numbers ----------------------------------------------------------------------------------------------

/** A PNG as Playwright writes it (8 bits, RGB or RGBA, not interlaced), as its pixels. */
function decodePng(file) {
  let width = 0;
  let height = 0;
  let channels = 0;
  const packed = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    const type = file.toString('ascii', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const [depth, colour, , , interlace] = data.subarray(8);
      if (depth !== 8 || interlace !== 0 || (colour !== 2 && colour !== 6)) throw new Error('A kind of PNG the walk does not read');
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') packed.push(data);
    at += 12 + length;
  }
  const lines = inflateSync(Buffer.concat(packed));
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = lines[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const corner = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0;
      let value = lines[y * (stride + 1) + 1 + x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const guess = left + up - corner;
        const [toLeft, toUp, toCorner] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
        value += toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
      }
      pixels[y * stride + x] = value & 255;
    }
  }
  return { width, height, channels, pixels };
}

/** How much of a picture is bright: near 1 for a white page, near 0 for a dark one with light text. */
function brightShare(png) {
  const { channels, pixels } = decodePng(png);
  let bright = 0;
  let count = 0;
  // every fourth pixel is enough to tell a page's colour
  for (let at = 0; at + 2 < pixels.length; at += channels * 4) {
    count++;
    if (0.2126 * pixels[at] + 0.7152 * pixels[at + 1] + 0.0722 * pixels[at + 2] > 150) bright++;
  }
  return bright / count;
}

// --- what a customer does ------------------------------------------------------------------------------------------------

const onShop = (url) => url.origin === new URL(shopUrl).origin;

/** On the mock's sign-in page: continues as Sara, and waits until the shop has taken the sign-in. */
async function continueAsSara(page) {
  await page.waitForURL(/\/id\/authorize/);
  const scopes = new URL(page.url()).searchParams.get('scope');
  check(scopes === 'openid email offline_access shop', `The sign-in is asked for the address alone: ${scopes}`);
  await page.locator('button[type=submit]').first().click();
  await page.waitForURL((url) => onShop(url) && !url.pathname.startsWith('/auth/'));
}

/** Signs in from the top bar and comes back to the page. */
async function signIn(page) {
  await page.locator('.top-bar__actions > .button').click();
  await continueAsSara(page);
  await page.locator('.avatar').waitFor();
}

/** Waits until a picture is drawn: one that the page's policy refuses, or that is not there, never is. */
async function pictureLoads(picture) {
  await picture.waitFor();
  const drawn = await picture.evaluate(async (image) => {
    await image.decode().catch(() => undefined);
    return image.naturalWidth > 0;
  });
  check(drawn, 'The picture is drawn');
}

/** On the mock's payment page: 'pay' by its one button, 'recurring' or 'once' where it has two, or 'cancel'. Back is the order's page. */
async function atPaymentPage(page, action) {
  await page.waitForURL(/\/pay\//);
  const button = { pay: 'form[action$="/pay"] button', cancel: 'form[action$="/cancel"] button' }[action];
  await page.locator(button ?? `form[action$="/pay"] button[value="${action}"]`).click();
  await page.waitForURL((url) => onShop(url) && url.pathname.startsWith('/orders/'));
}

/** The checkout's button, once it takes a press: it waits while the API is asked for the price. */
const payButton = (page) => page.locator('.pay__button[aria-disabled="false"]');

/** From a checkout page, signed in: presses the pay button and waits for the mock's payment page. */
async function toPaymentPage(page) {
  await payButton(page).click();
  await page.waitForURL(/\/pay\//);
}

/** What an element says. The marks that keep a price or an English text left to right in a Persian page are not words. */
const text = async (page, selector) => (await page.locator(selector).first().innerText()).replace(/[\u2066-\u2069]/g, '');

/** Waits for the plans themselves: the shapes that stand in for them have no links. */
const plans = (page) => page.locator('a.term__action').first().waitFor();

// --- the walk --------------------------------------------------------------------------------------------------------------

async function happyPath() {
  const visit = await open();
  const { page } = visit;

  // the plans
  await page.goto(shopUrl);
  await plans(page);
  check((await page.title()) === 'Falcon VPN', `The tab's title is "${await page.title()}"`);
  check((await page.locator('.term').count()) === 5, 'The plans page shows 5 terms');
  check((await text(page, '.brand__name')) === 'Falcon VPN', "The top bar has the shop's name");
  check((await text(page, '.brand-mark')) === 'F', "Without an icon the mark is the name's first letter");
  const featured = page.locator('.term--featured').first();
  check((await featured.locator('.term__badge').innerText()) === 'Best value', 'The featured term is set apart');
  check((await featured.locator('.price').innerText()) === '$33.60', 'The featured term costs $33.60');
  check((await featured.locator('.price-was').innerText()) === '$42.00', 'The list price is struck through');
  check((await featured.locator('.term__monthly').innerText()) === '$2.80 a month', 'A long term shows its price a month');
  check((await featured.locator('.term__promo').innerText()).includes('Launch: 20% off'), "The promotion's own words show");
  check((await page.locator('.footer__link').count()) === 3, 'The footer has the three links');
  const tab = await page.evaluate(() => ({
    icon: document.querySelector('link[rel="icon"]')?.getAttribute('href') ?? '',
    bars: [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => `${meta.media} ${meta.content}`),
  }));
  check(
    tab.icon.startsWith('data:image/svg+xml,') && decodeURIComponent(tab.icon).includes('>F</text>'),
    "The tab's icon is the shop's letter, not an icon of ours",
  );
  check(
    tab.bars.length === 2 && tab.bars.every((bar) => /^\(prefers-color-scheme: (light|dark)\) #[0-9a-f]{6}$/.test(bar)),
    `The browser's bars take the page's colour in both looks: ${tab.bars.join('; ')}`,
  );
  await look(visit);

  // the checkout: a visitor may look and try a code before signing in
  await page.locator('a.term__action').first().click();
  await page.waitForURL(/\/checkout\//);
  await page.locator('.pay__button').waitFor();
  check((await text(page, '.summary__product')) === 'Premium', 'The checkout names the product');
  check((await page.getByText('Sold by Falcon VPN', { exact: true }).count()) === 1, 'and says who sells it');
  check((await text(page, '.totals__row--total .price')) === '$5.00', 'The checkout shows the price');
  check((await text(page, '.pay__button')) === 'Sign in to pay', 'A visitor is told to sign in');
  await page.locator('#promo').fill('WELCOME');
  await page.locator('.promo .button').click();
  await page.locator('.notice--success').waitFor();
  check((await text(page, '.promo__outcome')).includes('The code WELCOME is applied.'), 'The page says the code is applied');
  check((await text(page, '.totals__row--total .price')) === '$4.50', 'The code lowers the price');
  check((await text(page, '.totals .pill')).includes('Welcome: 10% off'), "The code's promotion is named");
  check(new URL(page.url()).searchParams.get('promo') === 'WELCOME', 'The address carries the code');
  await look(visit);

  // sign in, and come back with the plan and the code
  await payButton(page).click();
  await continueAsSara(page);
  await page.locator('.pay__who').waitFor();
  check(new URL(page.url()).searchParams.get('promo') === 'WELCOME', 'The sign-in comes back with the code');
  check((await text(page, '.totals__row--total .price')) === '$4.50', "The price is still the code's");
  check((await text(page, '.pay__who')) === 'Signed in as sara@example.com', 'The page says who is signed in');
  check((await text(page, '.pay__button')) === 'Pay $4.50', 'The button pays the price shown');
  check(
    await page.evaluate(
      () => document.querySelector('.top-bar__actions').lastElementChild.querySelector('.avatar')?.textContent.trim() === 'S',
    ),
    "The customer's initials are at the bar's end",
  );
  const tokens = await page.evaluate(() => ({
    session: Object.keys(sessionStorage).filter((key) => key.startsWith('oidc.')).length,
    local: Object.keys(localStorage).filter((key) => key.startsWith('oidc.')).length,
  }));
  check(tokens.session > 0 && tokens.local === 0, 'The tokens are kept in sessionStorage alone');

  // pay
  await toPaymentPage(page);
  check((await page.locator('.amount').innerText()) === '$4.50', 'The payment page asks for the price shown');
  await atPaymentPage(page, 'pay');
  await page.locator('h1.order__title').waitFor();
  check(/Payment received|Waiting for your payment/.test(await text(page, 'h1.order__title')), 'The order page waits, and says so');
  check((await text(page, '.order__text')).includes('every 2 seconds'), 'It says how often it asks again');
  await look(visit);

  // the code
  await page.locator('.code').waitFor();
  check((await text(page, 'h1.order__title')) === 'Your code is ready', 'The page says the code is ready');
  const groups = await page.locator('.code__group').allInnerTexts();
  check(
    groups.length === 5 && groups.every((group) => /^\d{4}$/.test(group)),
    `The code shows in five groups of four: ${groups.join(' ')}`,
  );
  check((await page.locator('.code').evaluate((element) => getComputedStyle(element).direction)) === 'ltr', 'The code reads left to right');
  check((await page.locator('.step').count()) === 3, 'The three steps to use it show');
  check(
    (await text(page, '.order__life')) === 'It works for 1 month. The time starts when you first use it.',
    'The page says when the code ends',
  );
  await page.locator('.card .button--primary').click();
  await page.locator('.card .button--primary', { hasText: 'Copied' }).waitFor();
  check((await page.evaluate(() => navigator.clipboard.readText())) === groups.join(''), 'Copy puts the 20 digits on the clipboard');
  await look(visit);

  // My codes
  await page.locator('.top-link[href="/orders"]').click();
  await page.locator('a.order-row').first().waitFor();
  check((await page.locator('a.order-row').count()) === 1, 'My codes lists the order');
  check((await text(page, '.order-row__title')) === 'Premium · 1 month', 'The order is named by what was bought');
  check((await text(page, 'a.order-row .pill')) === 'Code ready', 'The order says its code is ready');
  await look(visit);
  await page.locator('a.order-row').first().click();
  await page.locator('.code').waitFor();
  check((await page.locator('.code__group').allInnerTexts()).join('') === groups.join(''), 'The order opens with the same code');

  // the order's invoice, one link from its details: the payment service's page, beside the shop and in its language
  check((await text(page, '.facts a.link')) === 'View invoice 1', 'A paid order leads to its invoice');
  const [invoicePage] = await Promise.all([page.context().waitForEvent('page'), page.locator('.facts a.link').click()]);
  await invoicePage.waitForLoadState();
  check((await text(invoicePage, 'h1')) === 'Invoice 1', "The link opens the order's invoice");
  check((await text(invoicePage, '.tag')).endsWith(', en'), "The invoice opens in the shop's language");
  await invoicePage.close();

  // Invoices, in the customer's menu, lists it by its number
  await page.locator('.menu__trigger', { has: page.locator('.avatar') }).click();
  await page.locator('a.menu__item[href="/invoices"]').click();
  await page.locator('a.order-row').first().waitFor();
  check(new URL(page.url()).pathname === '/invoices', 'The menu leads to the invoices');
  check((await text(page, '.order-row__title')) === 'Invoice 1', 'Invoices lists the invoice by its number');
  check((await text(page, '.order-row__meta')).includes('$4.50'), 'Invoices says what was paid');
  check(
    (await page.locator('a.order-row').first().getAttribute('href')).includes('/pay/invoices/1?lang=en'),
    'An invoice opens at the payment service',
  );
  await look(visit);

  // sign out
  await page.locator('.menu__trigger', { has: page.locator('.avatar') }).click();
  check((await text(page, '.menu__who')).includes('sara@example.com'), "The customer's menu says who is signed in");
  await page.locator('button.menu__item').click();
  await page.waitForURL(/\/auth\/signed-out/);
  await page.locator('.status__title').waitFor();
  check((await text(page, '.status__title')) === 'You are signed out', 'The sign-out ends on its own page');
  check((await page.locator('.avatar').count()) === 0, 'The top bar offers Sign in again');
  check(
    (await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('oidc.user')).length)) === 0,
    'The tokens are gone',
  );
  await look(visit);
  await close(visit);
}

/** A code that renews by itself: said before with its prices, chosen on the payment page, shown with its next payment, stopped and begun again. */
async function renewsByItself() {
  mock.set('autoRenew', 'choice');
  mock.set('delivery', 0);
  const visit = await open({ folder: 'renewal' });
  const { page } = visit;
  const after = () => page.locator('.product').first().locator('.term__after').allInnerTexts();
  const choices = () => page.locator('.agree__choices > div').allInnerTexts();

  // the plans: one card for a length, with what it costs once an offer is over, and where renewing is chosen
  await page.goto(shopUrl);
  await plans(page);
  check((await page.locator('input[type="checkbox"]').count()) === 0, 'The shop itself asks nothing about renewing');
  check(
    (await after()).join(' | ') === 'Then $42.00 every 12 months.',
    `The card of the offer says what follows: ${(await after()).join(' | ')}`,
  );
  check((await text(page, '.product__note')).startsWith('You choose on the payment page:'), 'Where it is chosen is said');
  await look(visit, 'plans');

  // the checkout: what each choice on the payment page charges stands right above the button that leads there
  await page.locator('a.term__action').first().click();
  await page.locator('.agree').waitFor();
  const [recurring, once] = await choices();
  check(recurring.startsWith('Recurring Payment\n'), `The first choice is named as its button is: ${recurring}`);
  check(recurring.includes('You pay $5.00 today, then $5.00 a month until you cancel.'), 'It says every price');
  check(recurring.includes(`If you pay today, the next payment is on ${dayIn(1, 1)},`), 'and the day of the next payment');
  check(recurring.includes('You can change it or cancel at any time in My codes.'), 'and how it is stopped');
  check(once.startsWith('One-Time Payment\n'), `The second one too: ${once}`);
  check(once.includes('You pay $5.00 today, and nothing is charged later.'), 'It says that nothing follows');
  check(
    (await text(page, '.agree > .agree__more')).startsWith('Not every payment method can renew'),
    'and why the first may be missing there',
  );
  await look(visit, 'checkout');

  // an offer is for the first payment: both prices are said
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
  await page.locator('.agree').waitFor();
  check(
    (await choices())[0].includes('You pay $33.60 today, then $42.00 every 12 months until you cancel.'),
    'A lower first price does not hide the next one',
  );

  // the sign-in comes back to the length that was chosen, and the payment page has the two buttons
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await payButton(page).click();
  await continueAsSara(page);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'recurring');
  await page.locator('.renewal').waitFor();
  check((await text(page, '.order__life')) === `It works until ${dayIn(1)}.`, 'A code that can renew has an end from the start');
  const words = () => text(page, '.renewal p');
  check((await words()) === `It renews automatically. The next payment is $5.00 on ${dayIn(1, 1)}.`, `The page says: ${await words()}`);
  await look(visit, 'code');

  // the payment method is the payment service's to show
  const action = (name) => page.locator('.renewal__actions .button', { hasText: name });
  await action('Payment method').click();
  await page.waitForURL(/\/pay\/methods/);
  await page.locator('a').click();
  await page.locator('.renewal').waitFor();

  // stopped: asked once, with what it means; and begun again as easily
  await action('Cancel renewal').click();
  await page.locator('.renewal p', { hasText: `You are not charged again, and your code works until ${dayIn(1)}.` }).waitFor();
  await look(visit, 'cancel');
  await action('Keep it').click();
  await page.locator('.renewal p', { hasText: 'It renews automatically.' }).waitFor();
  await action('Cancel renewal').click();
  await action('Cancel renewal').click();
  await page.locator('.renewal p', { hasText: 'It does not renew any more.' }).waitFor();
  await look(visit, 'canceled');
  await page.locator('.top-link[href="/orders"]').click();
  await page.locator('.order-row__meta', { hasText: 'Works until' }).waitFor();
  await page.locator('a.order-row').first().click();
  await action('Renew automatically again').click();
  await page.locator('.renewal p', { hasText: 'It renews automatically.' }).waitFor();
  await page.locator('.top-link[href="/orders"]').click();
  await page.locator('.order-row__meta', { hasText: 'Renews on' }).waitFor();
  await look(visit, 'my-codes');

  // the payment method is refused: the page says so, and leads to the checkout of the same length, to pay by hand with another one
  mock.set('renewal', 'refused');
  await page.reload();
  await page.locator('a.order-row .pill', { hasText: 'Payment refused' }).waitFor();
  await page.locator('a.order-row').first().click();
  await page.locator('.renewal .notice--warning').waitFor();
  check((await text(page, '.renewal .notice--warning')).startsWith('Your payment method was refused.'), 'A refused method is said');
  await look(visit, 'refused');
  const digits = (await page.locator('.code__group').allInnerTexts()).join('');
  await action('Pay now').click();
  await page.locator('.pay__who').waitFor();
  check(page.url().includes(`/checkout/${termOf('Premium', 1)}?renew=`), `Paying by hand begins with the same length: ${page.url()}`);
  // the new time follows the old one
  await page.locator('.agree', { hasText: `If you pay today, the next payment is on ${dayIn(2, 1)},` }).waitFor();
  await toPaymentPage(page);
  mock.set('renewal', 'ok');
  await atPaymentPage(page, 'recurring');
  await page.locator('h1.order__title', { hasText: 'Your code runs on' }).waitFor();
  await page.locator('.code__group').first().waitFor();
  check((await page.locator('.code__group').allInnerTexts()).join('') === digits, 'It is the same code');
  check((await text(page, '.order__life')) === `It works until ${dayIn(2)}.`, 'and it runs a month longer');

  // the bank takes its time
  mock.set('renewal', 'charging');
  await page.reload();
  await page.locator('.renewal p', { hasText: 'The next payment is under way.' }).waitFor();

  // what is paid later changes while the customer reads, and today's price stays: nothing is ordered, and the page says it anew
  const yearly = mock.shop.products[0].terms.find((term) => term.months === 12);
  await page.goto(`${shopUrl}/checkout/${yearly.termId}`);
  await page.locator('.pay__who').waitFor();
  await page.locator('.totals[aria-busy="false"]').waitFor();
  const before = mock.orders.length;
  yearly.list.USD = 56;
  mock.shop.launch.off = 0.4;
  await payButton(page).click();
  await page.locator('.pay .notice--danger', { hasText: 'The price has changed.' }).waitFor();
  await page.locator('.agree', { hasText: 'You pay $33.60 today, then $56.00 every 12 months until you cancel.' }).waitFor();
  check(mock.orders.length === before, 'Nothing was ordered at payments that were not shown');

  // a term that an offer gives away has no payment page: nothing to choose, nothing charged, and the code is there at once
  mock.shop.launch.off = 1;
  await page.goto(`${shopUrl}/checkout/${yearly.termId}`);
  await page.locator('.agree', { hasText: 'You pay nothing today, and nothing is charged later.' }).waitFor();
  check((await page.locator('.agree__choices').count()) === 0, 'There is no choice to make');
  await look(visit, 'checkout-free');
  await payButton(page).click();
  await page.waitForURL((url) => onShop(url) && url.pathname.startsWith('/orders/'));
  await page.locator('.renewal p', { hasText: 'It does not renew by itself.' }).waitFor();
  await close(visit, { expect: [refusal(409)] });
}

/** A code that was paid for once: its next term is its customer's to pay, by hand, and it stays the same code. */
async function renewedByHand() {
  mock.set('autoRenew', 'off');
  mock.set('delivery', 0);
  const visit = await open({ folder: 'renewal' });
  const { page } = visit;
  const action = (name) => page.locator('.renewal__actions .button', { hasText: name });
  await page.goto(shopUrl);
  await plans(page);
  await signIn(page);
  const buy = async (months, how) => {
    await page.goto(`${shopUrl}/checkout/${termOf('Premium', months)}`);
    await page.locator('.pay__who').waitFor();
    await toPaymentPage(page);
    await atPaymentPage(page, how);
    await page.locator('.code').waitFor();
    return new URL(page.url()).pathname.split('/').at(-1);
  };

  // of a product that can't renew, a code's time begins at its first use: it has nothing to renew before, and an address that asks for it
  // is answered in words
  const unused = await buy(1, 'pay');
  check((await page.locator('.renewal').count()) === 0, 'A code that was not used yet offers no renewal');
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}?renew=${unused}`);
  await page.locator('.pay__who').waitFor();
  check((await page.locator('.agree').count()) === 0, 'Where nothing can renew by itself, no choice is told');
  await payButton(page).click();
  await page.locator('.pay .notice--danger', { hasText: 'This code has no end yet' }).waitFor();

  // of one that can, whoever pays once has an end too; the payment page of a shop that can keep no payment method has one button
  mock.set('autoRenew', 'no-methods');
  const bought = await buy(12, 'pay');
  const digits = (await page.locator('.code__group').allInnerTexts()).join('');
  check((await text(page, '.order__life')) === `It works until ${dayIn(12)}.`, 'It has an end from the start');
  await page.locator('.renewal p', { hasText: 'It does not renew by itself.' }).waitFor();
  await look(visit, 'by-hand');

  // in its last days its next term is due: said in the list, and on its page with the way to pay it
  mock.set('autoRenew', 'choice');
  mock.act('near-codes');
  await page.locator('.top-link[href="/orders"]').click();
  await page.locator('a.order-row .pill', { hasText: 'Ends soon' }).first().waitFor();
  await look(visit, 'my-codes-due');
  await page.goto(`${shopUrl}/orders/${bought}`);
  await page.locator('.renewal .notice--warning', { hasText: 'Your code ends on' }).waitFor();
  await look(visit, 'due');
  await action('Renew').click();
  await page.locator('.pay__who').waitFor();
  await page.locator('.totals[aria-busy="false"]').waitFor();
  check(page.url().includes(`/checkout/${termOf('Premium', 12)}?renew=${bought}`), 'Renewing begins with the length that was paid last');
  check((await text(page, 'h1')) === 'Renew your code', 'The checkout is for the code');
  check((await page.locator('.pay__note').last().innerText()) === 'You pay on the payment page. Then your code runs on.', 'and says so');
  check((await text(page, '.totals__row--total .price')) === '$42.00', 'An offer for the first term is not for the second');
  const ends = mock.orders.find((order) => order.orderId === bought).expirationTime;
  await page.locator('.agree', { hasText: `the next payment is on ${dayIn(12, 1, ends)},` }).waitFor();
  await look(visit, 'renew-checkout');

  // another length: the plans of its own product alone
  await page.locator('.pay__back').click();
  await plans(page);
  check((await text(page, '.plans__title')) === 'Renew your code', 'The plans are for the code');
  check((await page.locator('.product').count()) === 1, 'and of its product alone');
  await look(visit, 'renew-plans');
  await page.locator('a.term__action').first().click();
  await page.locator('.pay__who').waitFor();

  // left unpaid, it waits with the code
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.goto(`${shopUrl}/orders`);
  await page.locator('a.order-row').first().waitFor();
  check((await page.locator('a.order-row').count()) === 2, 'A renewal is no code of its own');
  check((await text(page, 'a.order-row .pill')) === 'Renewal under way', 'The code says that its renewal is under way');
  await page.locator('a.order-row').first().click();
  await action('Continue').click();
  await page.locator('.order__actions .button', { hasText: 'Pay now' }).click();
  await atPaymentPage(page, 'once');
  await page.locator('h1.order__title', { hasText: 'Your code runs on' }).waitFor();
  await page.locator('.code__group').first().waitFor();
  check((await page.locator('.code__group').allInnerTexts()).join('') === digits, 'It is the same code');
  await page.locator('.renewal p', { hasText: 'It does not renew by itself.' }).waitFor();
  await look(visit, 'renewed');

  // once it has ended it is renewed all the same, and begins with the month that was paid last
  mock.act('end-codes');
  await page.goto(`${shopUrl}/orders`);
  await page.locator('a.order-row .pill', { hasText: 'Ended' }).first().waitFor();
  await look(visit, 'ended');
  await page.goto(`${shopUrl}/orders/${bought}`);
  await action('Renew').click();
  await page.waitForURL((url) => url.pathname.endsWith(`/checkout/${termOf('Premium', 1)}`));
  await close(visit, { expect: [refusal(409)] });
}

/** What the shop has no hand in any more: a code whose maker it let go, and one that an app store charges for. */
async function codesOfOthers() {
  mock.set('autoRenew', 'choice');
  mock.set('delivery', 0);
  const visit = await open({ folder: 'renewal' });
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);
  await signIn(page);
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'once');
  await page.locator('.code').waitFor();
  const orderUrl = page.url();

  // its store renews it, and has a page for that; the end that is near asks nothing here
  mock.act('near-codes');
  for (const [store, name] of [
    ['GooglePlay', 'Google Play'],
    ['AppStore', 'App Store'],
  ]) {
    mock.set('store', store);
    await page.goto(orderUrl);
    await page.locator('.renewal p', { hasText: `its store (${name}) charges you for it. Renew or cancel it there.` }).waitFor();
    check((await page.locator('.renewal__actions .button').allInnerTexts()).join() === name, 'The one way on is to the store');
  }
  await look(visit, 'at-a-store');
  await page.goto(`${shopUrl}/orders`);
  await page.locator('a.order-row').first().waitFor();
  check(
    (await text(page, 'a.order-row .pill')) === 'Code ready',
    `A code that a store renews is told as ${await text(page, 'a.order-row .pill')}`,
  );
  mock.set('store', 'none');

  // the shop can't show it any more: said so, with where to ask, and nothing to try again
  mock.set('code', 'gone');
  await page.goto(orderUrl);
  await page.locator('h1.order__title', { hasText: 'This code is no longer here' }).waitFor();
  check(
    (await text(page, '.order__text')).includes('Wherever you entered it, it works until it ends.'),
    'It is told that the code works on',
  );
  check((await page.locator('.code, .steps, .renewal').count()) === 0, 'Nothing is said of a code to type or to renew');
  check((await text(page, '.order__actions')) === 'See the plans', 'A new plan is a way on');
  check((await page.getByRole('button', { name: 'Try again' }).count()) === 0, 'Nothing can be tried again');
  await look(visit, 'gone');
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}?renew=${orderUrl.split('/').at(-1)}`);
  await page.locator('.pay__who').waitFor();
  await payButton(page).click();
  await page.locator('.pay .notice--danger', { hasText: "The shop can't renew this code any more." }).waitFor();
  await close(visit, { expect: [refusal(409)] });
}

async function promotionCodes() {
  const visit = await open();
  const { page } = visit;
  const tryCode = async (code) => {
    await page.locator('#promo').fill(code);
    await page.locator('.promo .button').click();
    await page.locator('.promo__outcome .notice').filter({ hasText: code }).waitFor();
    return text(page, '.promo__outcome');
  };

  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__button').waitFor();
  for (const [code, words] of [
    ['NOPE', 'We do not know the code NOPE.'],
    ['SOON', 'The code SOON does not work yet.'],
    ['ENDED', 'The code ENDED has ended.'],
    ['USEDUP', 'The code USEDUP has been used up.'],
    ['VIP', 'The code VIP is not for your account.'],
    ['FAMILY10', 'The code FAMILY10 is not for this plan.'],
  ]) {
    check((await tryCode(code)).includes(words), `The code ${code} is answered in the page's own words`);
    check((await text(page, '.totals__row--total .price')) === '$5.00', `The code ${code} changes no price`);
  }

  // a code that is no better than the promotion everyone gets
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
  await page.locator('.pay__button').waitFor();
  check((await tryCode('WELCOME')).includes('Your price is already better'), 'A code that is no better says so');
  check((await text(page, '.totals__row--total .price')) === '$33.60', 'The better price stays');
  await look(visit);

  // an applied code has a line of its own in the sums: the money it saves, or the months it adds
  const codeLine = async () => (await text(page, '.totals__row--code')).replace(/\s+/g, ' ');
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__button').waitFor();
  check((await page.locator('.totals__row--code').count()) === 0, 'Without a code the sums have no line of one');
  await tryCode('WELCOME');
  check(
    (await codeLine()) === 'Code WELCOME Welcome: 10% off -$0.50',
    `A code that lowers the price says by how much, under its own name: ${await codeLine()}`,
  );
  check((await text(page, '.totals__base')) === '$5.00', 'The line above it is the price without the code, so the three add up');
  await look(visit, 'code-saves');
  await tryCode('LONGER');
  check(
    (await codeLine()) === 'Code LONGER Longer: 3 months free 3 months more',
    `A code that adds months says how many: ${await codeLine()}`,
  );
  check((await text(page, '.totals__row--total .price')) === '$5.00', 'and the price stays');
  await look(visit, 'code-adds-months');
  await tryCode('NOPE');
  check((await page.locator('.totals__row--code').count()) === 0, 'A code that is not applied has no line');

  // a code that lowers the price where the shop's own offer would have added months: the line says what it costs too
  mock.shop.launch.months = 3;
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
  await page.locator('.pay__button').waitFor();
  await tryCode('DEEP');
  check(
    (await codeLine()) === 'Code DEEP Deep: 30% off -$4.20 3 months fewer',
    `A code that costs months says so beside what it saves: ${await codeLine()}`,
  );
  const base = (await text(page, '.totals__base')).replace(/\s+/g, ' ');
  check(base === '$42.00 $33.60', `What it costs without the code is the shop's own offer, struck against the list's price: ${base}`);
  check((await text(page, '.totals__row--total .price')) === '$29.40', 'and the three add up: $33.60 less $4.20');
  await look(visit, 'code-costs-months');
  mock.shop.launch.months = 0;

  // an applied code can be taken off again
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 3)}?promo=WELCOME`);
  await page.locator('.notice--success').waitFor();
  check((await text(page, '.totals__row--total .price')) === '$12.15', 'A code in the address is applied');
  await page.locator('.promo__remove').click();
  await page.locator('.notice--success').waitFor({ state: 'detached' });
  check((await text(page, '.totals__row--total .price')) === '$13.50', 'Remove gives the price without the code');
  check(!page.url().includes('promo'), 'The address has the code no more');
  await close(visit);
}

async function refusedPrice() {
  const visit = await open();
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);
  await signIn(page);
  // the API's own price is in before the promotion ends: else the page would simply show the new price
  const priced = page.waitForResponse((response) => response.url().endsWith('/quote'));
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
  await page.locator('.pay__who').waitFor();
  await priced;
  await page.locator('.totals[aria-busy="false"]').waitFor();
  check((await text(page, '.pay__button')) === 'Pay $33.60', "The checkout shows the promotion's price");

  // the promotion ends while the customer looks at the page
  mock.set('promotion', 'off');
  await payButton(page).click();
  await page.locator('.pay .notice--danger').waitFor();
  check(
    (await text(page, '.pay .notice--danger')) === 'The price has changed. Check the new price, then pay.',
    'The refusal is said in plain words',
  );
  await page.locator('.pay__button', { hasText: 'Pay $42.00' }).waitFor();
  check(new URL(page.url()).pathname.startsWith('/checkout/'), 'The customer is still at the checkout');
  check(mock.orders.length === 0, 'Nothing was ordered');
  await look(visit, 'refused-price');

  // the button works again, at the new price
  await toPaymentPage(page);
  check((await page.locator('.amount').innerText()) === '$42.00', 'The second press pays the new price');
  await close(visit, { expect: [refusal(409)] });
}

async function refusedOrders() {
  const visit = await open();
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);
  await signIn(page);
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__who').waitFor();

  mock.set('order', 'not-available');
  await payButton(page).click();
  await page.locator('.pay .notice--danger').waitFor();
  check(
    (await text(page, '.pay .notice--danger')).includes("The shop can't deliver right now. Nothing was charged."),
    "A shop that can't deliver says nothing was charged",
  );
  await look(visit);

  mock.set('order', 'not-offered');
  await payButton(page).click();
  await page.locator('.pay .notice--danger', { hasText: 'not sold any more' }).waitFor();

  // a double click orders once
  mock.set('order', 'ok');
  await payButton(page).dblclick();
  await page.waitForURL(/\/pay\//);
  check(mock.orders.length === 1, `A double click made ${mock.orders.length} orders`);

  // Back from the payment page: the checkout is there again, and its button works
  await page.goBack();
  await page.locator('.pay__button[aria-disabled="false"]', { hasText: 'Pay $5.00' }).waitFor();
  await toPaymentPage(page);
  await close(visit, { expect: [refusal(503), refusal(409)] });
}

async function canceledOrders() {
  const visit = await open();
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);
  await signIn(page);

  // Cancel on the payment page: the order still waits, and offers to pay
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.locator('.order__actions .button').waitFor();
  check((await text(page, 'h1.order__title')) === 'Waiting for your payment', 'An unpaid order waits for its payment');
  check((await text(page, '.order__actions .button')) === 'Pay now', 'An unpaid order offers "Pay now"');
  await look(visit);

  // not paid in time: the page learns it by itself, and says nothing was charged
  mock.act('cancel-unpaid');
  await page.locator('h1.order__title', { hasText: 'This order was canceled' }).waitFor();
  check(
    (await text(page, '.order__text')).includes('If you did not pay, nothing was charged.'),
    'A canceled order says nothing was charged',
  );
  check((await text(page, '.order__actions')) === 'See the plans', 'A canceled order offers no payment, only the way to the plans');
  await look(visit);

  // paid, and no code could be made: the money goes back
  mock.set('payment', 'cancel');
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 3)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'pay');
  await page.locator('h1.order__title', { hasText: 'This order was canceled' }).waitFor();
  check(
    (await text(page, '.order__text')) === 'We could not make your code. Your money goes back to you.',
    'A paid order that is canceled says the money goes back',
  );

  // "Pay now" from My codes pays an order that waited
  mock.set('payment', 'ok');
  await page.goto(`${shopUrl}/checkout/${termOf('Family', 1)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.goto(`${shopUrl}/orders`);
  await page.locator('a.order-row').first().waitFor();
  check((await page.locator('a.order-row').count()) === 3, 'My codes lists the three orders');
  check(
    (await page.locator('a.order-row .pill').allInnerTexts()).join(', ') === 'Waiting for payment, Canceled, Canceled',
    'The newest order is first, each with its state',
  );
  await page.locator('a.order-row').first().click();
  await page.locator('.order__actions .button').click();
  await atPaymentPage(page, 'pay');
  await page.locator('.code').waitFor();
  await close(visit);
}

async function longWait() {
  const visit = await open();
  const { page } = visit;
  // the page's own clock, so three minutes pass in a moment
  await page.clock.install();
  await page.goto(shopUrl);
  await plans(page);
  await signIn(page);
  mock.set('delivery', 3_600_000);
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'pay');
  await page.locator('h1.order__title', { hasText: 'Payment received' }).waitFor();

  const before = mock.orders.length;
  for (let passed = 0; passed < 185; passed += 5) {
    await page.clock.runFor(5000);
    // lets the answers of these five seconds arrive
    await sleep(40);
  }
  await page.locator('h1.order__title', { hasText: 'This takes longer than usual' }).waitFor();
  check(mock.orders.length === before, 'The wait orders nothing');
  check((await text(page, '.order__actions .button')) === 'Check again', 'After three minutes the page offers to look again');
  await look(visit, 'order-gave-up');

  // it stopped asking: nothing changes by itself, until the customer looks again
  mock.set('delivery', 0);
  await page.clock.runFor(10_000);
  await sleep(200);
  check((await text(page, 'h1.order__title')) === 'This takes longer than usual', 'A page that gave up asks no more');
  await page.locator('.order__actions .button').click();
  await page.locator('.code').waitFor();
  await close(visit);
}

async function shopNotThere() {
  const visit = await open();
  const { page } = visit;

  mock.set('shop', 'closed');
  await page.goto(shopUrl);
  await page.locator('.status__title').waitFor();
  check((await text(page, '.status__title')) === 'This shop is not open', 'A shop that is not there is one calm message');
  check((await page.locator('.term, .skeleton').count()) === 0, 'Nothing else shows');
  await look(visit);
  mock.set('shop', 'open');
  await page.locator('.status .button').click();
  await plans(page);

  mock.set('service', 'down');
  await page.goto(`${shopUrl}/orders`);
  await page.locator('.status__title').waitFor();
  check((await text(page, '.status__title')) === "We can't reach the shop", 'A service that does not answer is one calm message');
  await look(visit);
  mock.set('service', 'up');
  await page.locator('.status .button').click();
  await page.waitForURL(/\/id\/authorize/);
  await close(visit, { expect: [refusal(404), refusal(503)] });

  // a host that forgot the configuration: the same calm message, and a word in the log for whoever hosts the shop
  const unset = await open();
  await unset.context.route('**/shop.config.json', (route) => route.fulfill({ status: 404, body: 'Not found' }));
  await unset.page.goto(shopUrl);
  await unset.page.locator('.status__title', { hasText: "We can't reach the shop" }).waitFor();
  check((await unset.page.locator('.status .button').count()) === 1, 'It offers "Try again"');
  await look(unset);
  await close(unset, { expect: [refusal(404), /cannot start without its configuration/] });
}

async function slowAnswer() {
  const firstCardTop = (page) =>
    page
      .locator('.term')
      .first()
      .evaluate((card) => Math.round(card.getBoundingClientRect().top));
  /** Loads the plans over the slow API, and answers where the first card stood as a shape and stands as a plan. */
  const loadSlowly = async (visit, picture) => {
    const { page } = visit;
    await page.goto(shopUrl, { waitUntil: 'commit' });
    await page.locator('.plans[aria-hidden="true"] .term').first().waitFor();
    check((await page.locator('.load-bar').count()) === 1, 'A line under the top bar says the shop loads');
    const shapes = await page.locator('.plans[aria-hidden="true"] .term').count();
    const before = await firstCardTop(page);
    await look(visit, picture);
    await plans(page);
    await sleep(300);
    const shift = await page.evaluate(() => window.__shift);
    check(shift < 0.05, `The page moved while it loaded (layout shift ${shift.toFixed(3)})`);
    check((await page.locator('.load-bar').count()) === 0, 'The line goes when the shop is there');
    return { shapes, before, after: await firstCardTop(page) };
  };

  // the common case, one product whose codes can renew, on a first visit: the plans come where their shapes stood
  mock.set('autoRenew', 'choice');
  mock.set('delay', 1500);
  mock.shop.products = mock.shop.products.slice(0, 1);
  const first = await open();
  const one = await loadSlowly(first, 'plans-loading');
  check(one.shapes === 3, 'A first visit shows three cards as shapes');
  check(one.before === one.after, `The first plan stands where its shape stood (${one.before} px, then ${one.after} px)`);
  await close(first);

  // a shop with two products: from the second visit on, the shapes are the size the page had
  restoreSample();
  const again = await open();
  await loadSlowly(again);
  const second = await loadSlowly(again, 'plans-loading-again');
  check(
    second.before === second.after,
    `On a second visit the first plan stands where its shape stood (${second.before} px, then ${second.after} px)`,
  );
  await close(again);
}

async function signInAgain() {
  const visit = await open();
  const { page } = visit;
  let signIns = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame() && /\/id\/authorize/.test(frame.url())) signIns++;
  });

  // a visitor who opens My codes is sent to sign in, and comes back to it
  await page.goto(`${shopUrl}/orders`);
  await continueAsSara(page);
  await page.locator('.status__title').waitFor();
  check(new URL(page.url()).pathname === '/orders', 'The sign-in comes back to the page that needed it');
  check((await text(page, '.status__title')) === 'No codes yet', 'A customer without orders gets a friendly line');
  check((await text(page, '.status .button')) === 'See the plans', 'and the way to the plans');
  await look(visit);
  check(signIns === 1, 'One sign-in');

  // an access token that ran out is renewed quietly
  mock.act('expire-tokens');
  await page.reload();
  await page.locator('.status__title', { hasText: 'No codes yet' }).waitFor();
  check(signIns === 1, 'A token that ran out is renewed without a new sign-in');

  // a shop that does not know the sign-in any more is told again, quietly
  mock.act('forget-customers');
  await page.reload();
  await page.locator('.status__title', { hasText: 'No codes yet' }).waitFor();
  check(signIns === 1, 'A shop that forgot the customer is told again without a new sign-in');

  // a sign-in that has ended leads to the sign-in page, and back
  mock.act('end-sign-ins');
  await page.reload();
  await continueAsSara(page);
  await page.locator('.status__title', { hasText: 'No codes yet' }).waitFor();
  check(signIns === 2 && new URL(page.url()).pathname === '/orders', 'A 401 leads to the sign-in and back to the page');
  await close(visit, { expect: [refusal(401), refusal(400), refusal(404)] });

  // a token that is about to run out is renewed before a call uses it: the API never has to refuse it
  mock.set('tokenLife', 20);
  const second = await open();
  let renewals = 0;
  second.page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/id/token') && (request.postData() ?? '').includes('refresh_token'))
      renewals++;
  });
  await second.page.goto(shopUrl);
  await plans(second.page);
  await signIn(second.page);
  await second.page.locator('.top-link[href="/orders"]').click();
  await second.page.locator('.status__title', { hasText: 'No codes yet' }).waitFor();
  check(renewals >= 1, 'A token with seconds left is renewed first');
  await close(second);

  // an order's own address, opened where nobody is signed in: sign in, and the order shows
  mock.set('tokenLife', 3600);
  mock.set('delivery', 0);
  const buyer = await open();
  await buyer.page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await payButton(buyer.page).click();
  await continueAsSara(buyer.page);
  await buyer.page.locator('.pay__who').waitFor();
  await toPaymentPage(buyer.page);
  await atPaymentPage(buyer.page, 'pay');
  await buyer.page.locator('.code').waitFor();
  const address = buyer.page.url();
  const digits = (await buyer.page.locator('.code__group').allInnerTexts()).join('');
  await close(buyer);
  const later = await open();
  await later.page.goto(address);
  await continueAsSara(later.page);
  await later.page.locator('.code').waitFor();
  check(later.page.url() === address, 'The sign-in comes back to the order');
  check((await later.page.locator('.code__group').allInnerTexts()).join('') === digits, 'and the order shows its code');
  await close(later);
}

/** A visitor who goes back from the sign-in service without going on there: said in a word, and they get where they were going later. */
async function signInCanceled() {
  const visit = await open();
  const { page } = visit;
  const cancelAtCheckout = async () => {
    await plans(page);
    await page.locator('a.term__action').first().click();
    await payButton(page).click();
    await page.waitForURL(/\/id\/authorize/);
    await page.locator('button[name=cancel]').click();
    await page.locator('.status__title', { hasText: 'The sign-in was canceled' }).waitFor();
  };

  await page.goto(shopUrl);
  await cancelAtCheckout();
  check((await page.locator('.avatar').count()) === 0, 'Nobody is signed in');
  await look(visit, 'sign-in-canceled');
  await page.locator('.status a.button').click();

  await cancelAtCheckout();
  await page.locator('.status button.button').click();
  await continueAsSara(page);
  await page.locator('.pay__who').waitFor();
  check(new URL(page.url()).pathname.startsWith('/checkout/'), 'A sign-in after all comes back to the plan');
  await close(visit);
}

async function signInRefused() {
  const visit = await open();
  const { page } = visit;
  mock.set('signIn', 'email-not-verified');
  await page.goto(shopUrl);
  await plans(page);
  await page.locator('.top-bar__actions > .button').click();
  await page.waitForURL(/\/id\/authorize/);
  await page.locator('button[type=submit]').first().click();
  await page.locator('.status__title', { hasText: 'Confirm your email address first' }).waitFor();
  check((await page.locator('.avatar').count()) === 0, 'Nobody is signed in');
  check(
    (await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('oidc.user')).length)) === 0,
    'A refused sign-in leaves no tokens',
  );
  await look(visit, 'sign-in-email-not-verified');

  // an answer of the sign-in service that was used already
  mock.set('signIn', 'ok');
  await page.goto(`${shopUrl}/auth/callback?code=used&state=none`);
  await page.locator('.status__title', { hasText: 'We could not sign you in' }).waitFor();
  await page.locator('.status .button').click();
  await continueAsSara(page);
  await page.locator('.avatar').waitFor();
  await close(visit, { expect: [refusal(403)] });
}

/** The address the sign-in service sends a customer to whose sign-in ended away from the shop's tab. */
async function signInStartedByTheService() {
  const visit = await open();
  const { page } = visit;

  // no answer from the sign-in service: the page says so, and tries again on a press
  await page.route('**/id/.well-known/**', (route) => route.abort());
  await page.goto(`${shopUrl}/auth/sign-in?iss=https%3A%2F%2Felsewhere.example%2F`);
  await page.locator('.status .button').waitFor();
  check((await text(page, '.status__title')) !== 'Signing you in', 'A sign-in service that is away is said');
  await page.unroute('**/id/.well-known/**');
  await page.locator('.status .button').click();
  await page.waitForURL(/\/id\/authorize/);

  // nothing to press on the shop's side, and only its own sign-in service is asked, whatever issuer the address names
  await page.goto(`${shopUrl}/auth/sign-in?iss=https%3A%2F%2Felsewhere.example%2F`);
  await continueAsSara(page);
  await plans(page);
  await page.locator('.avatar').waitFor();
  check(new URL(page.url()).pathname === '/', 'The customer is at the plans, signed in');
  await close(visit, { expect: [/ERR_FAILED/] });
}

async function addressesThatLeadNowhere() {
  const visit = await open();
  const { page } = visit;
  await page.goto(`${shopUrl}/no/such/page`);
  await page.locator('.status__title').waitFor();
  check((await text(page, '.status__title')) === 'This page is not here', 'An unknown address has a page of its own');
  check((await page.title()) === 'Page not found · Falcon VPN', `The tab's title is "${await page.title()}"`);
  await look(visit);
  await page.locator('.status .button').click();
  await plans(page);

  // a plan the shop does not sell
  await page.goto(`${shopUrl}/checkout/01a28bb9-0000-7000-8000-000000000000`);
  await page.locator('.status__title', { hasText: 'This plan is not sold any more' }).waitFor();

  // an order that is not there
  await signIn(page);
  await page.goto(`${shopUrl}/orders/01a28bb9-0000-7000-8000-000000000000`);
  await page.locator('.status__title', { hasText: "We can't find this order" }).waitFor();
  await look(visit);
  await close(visit, { expect: [refusal(404)] });
}

async function currencyAndLanguage() {
  // a product that is sold in dollars alone
  mock.shop.products.push({
    productId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4f10',
    name: 'Dollars only',
    nameTranslations: {},
    description: 'A plan with no price in euros.',
    descriptionTranslations: {},
    terms: [{ termId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4f11', months: 1, isFeatured: false, list: { USD: 7 } }],
  });
  const visit = await open({ size: DESKTOP });
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);
  check((await page.locator('.plans__elsewhere').count()) === 0, 'In a currency that every product is sold in, nothing is said of another');

  // the currency: kept for the next visit, and taken to the checkout
  await page.locator('.segmented__option', { hasText: 'EUR' }).click();
  await page.locator('.price', { hasText: '€4.60' }).waitFor();
  // what the currency leaves out of the list is said, and not dropped in silence
  check(
    (await page.locator('.product', { hasText: 'Dollars only' }).count()) === 0,
    'A product without a price in euros is not in their list',
  );
  check(
    (await text(page, '.plans__elsewhere')) === 'Sold in another currency only: 1',
    'and the list says that one more is sold in another currency',
  );
  await page.reload();
  await page.locator('.price', { hasText: '€4.60' }).waitFor();
  await page.locator('a.term__action').first().click();
  await page.locator('.totals__row--total .price', { hasText: '€4.60' }).waitFor();
  await page.goBack();

  // the language menu by the keyboard
  const trigger = page.locator('.language-menu .menu__trigger');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.locator('.menu__panel').waitFor();
  check((await page.locator('.menu__item').count()) === 13, 'The menu has the 13 languages');
  // the chosen language takes the focus
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'English');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.activeElement?.getAttribute('lang') === 'ar');
  await page.keyboard.press('Escape');
  // Escape closes the menu and gives the button the focus back
  await page.locator('.menu__panel').waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.classList.contains('menu__trigger'));

  // Persian: right to left, with English where the language lacks a text
  await trigger.click();
  await page.locator('.menu__item', { hasText: 'فارسی' }).click();
  await page.locator('html[dir="rtl"]').waitFor();
  await page.locator('.term__action', { hasText: 'انتخاب' }).first().waitFor();
  check((await page.evaluate(() => document.documentElement.lang)) === 'fa', 'The page says its language');
  check((await text(page, '.plans__title')) === 'طرح خود را انتخاب کنید', "The page shows the language's words");
  check((await text(page, '.product__name')) === 'ویژه', "A product's name shows in the page's language where the API has it");
  check((await text(page, '.term__name')) === '۱ ماه', "A term's length is written as the language writes it");
  check(
    (await page
      .locator('.price')
      .first()
      .evaluate((element) => getComputedStyle(element).direction)) === 'ltr',
    'A price reads left to right',
  );
  await page.locator('.language-menu .menu__trigger').click();
  await page.locator('.menu__panel').waitFor();
  check((await text(page, '.menu__panel')).includes('English'), 'The menu shows every language in its own script');
  await page.keyboard.press('Escape');
  await page.locator('.menu__panel').waitFor({ state: 'detached' });
  await page.locator('a.term__action').first().click();
  await page.locator('.pay__button').waitFor();
  check((await text(page, '.pay__note')) === 'You sign in first. Then you pay.', 'A text the language lacks falls back to English');
  await look(visit);

  // the choice is kept, and another language shows its own words, as its dictionary has them
  await page.reload();
  await page.locator('html[dir="rtl"]').waitFor();
  await page.locator('.language-menu .menu__trigger').click();
  await page.locator('.menu__item', { hasText: 'Deutsch' }).click();
  await page.locator('html[lang="de"]').waitFor();
  const german = JSON.parse(readFileSync(here('../src/dictionary/de.json'), 'utf8'));
  check((await text(page, '.pay__button')) === german['checkout.sign_in_to_pay'], 'Another language shows its own words');
  await close(visit);
}

/** The shop's own icon: in the bar and on the browser's tab, and another one where the system is dark. */
async function shopsIcon() {
  for (const [icon, scheme, name] of [
    ['one', 'light', 'light'],
    ['one', 'dark', 'light'],
    ['two', 'light', 'light'],
    ['two', 'dark', 'dark'],
  ]) {
    mock.set('icon', icon);
    const visit = await open({ scheme, folder: 'icon' });
    const { page } = visit;
    await page.goto(shopUrl);
    await plans(page);
    const mark = page.locator('.brand-mark__image');
    await pictureLoads(mark);
    const address = `/icons/${name}?size=128`;
    check((await mark.evaluate((image) => image.currentSrc)).endsWith(address), `${icon} icon, ${scheme}: the bar shows the ${name} one`);
    const tab = await page.locator('link[rel="icon"]').getAttribute('href');
    check(tab.endsWith(address), `${icon} icon, ${scheme}: the tab shows the ${name} one`);
    check(
      (await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')).endsWith('/icons/light'),
      'A home screen gets the whole icon',
    );
    await look(visit, `${icon}-${scheme}`);

    // the visitor's system changes its look while the page is open
    const other = scheme === 'dark' ? 'light' : 'dark';
    await page.emulateMedia({ colorScheme: other });
    const expected = icon === 'two' ? other : 'light';
    await page.waitForFunction((end) => document.querySelector('link[rel="icon"]').href.endsWith(end), `/icons/${expected}?size=128`);
    await close(visit);
  }
}

async function appsPage() {
  // on an Android phone its own card comes first; the plans lead to the page, and the page back to the plans
  const visit = await open({ folder: 'download', userAgent: ANDROID });
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);
  await page.locator('.plans__app a').click();
  await page.locator('.device').first().waitFor();
  check(new URL(page.url()).pathname === '/download', 'The plans lead to the app');
  const names = async () => (await page.locator('.device__name').allInnerTexts()).join(', ');
  check((await names()) === 'Android, iPhone and iPad, Windows, Linux, Router', `Every device has a card: ${await names()}`);
  check((await page.locator('.device--visitors .device__name').innerText()) === 'Android', "The visitor's own device is marked");
  const ways = await page.locator('.device').first().locator('.device__ways a').allInnerTexts();
  check(
    ways.map((way) => way.trim()).join(', ') === 'Google Play, Galaxy Store, Download the file',
    `Android is there by: ${ways.join(', ')}`,
  );
  await page.locator('.device--visitors .how__title').click();
  check((await page.locator('.device--visitors .step').count()) === 3, 'The file has its three steps');
  await look(visit, 'phone-android');

  // a command is copied whole, and a router's is that of its processor
  const router = page.locator('.device', { hasText: 'OpenWrt' });
  await router.getByLabel('Intel or AMD').check();
  await router.getByRole('button', { name: 'Copy the command' }).click();
  await router.getByRole('button', { name: 'Copied' }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check(copied === (await router.locator('.command__text').innerText()).trim(), 'What is copied is what the page shows');
  check(
    copied.includes('FalconVPN-openwrt-x86_64.apk') && !copied.includes('aarch64'),
    `The command is of the chosen processor: ${copied}`,
  );
  await page.locator('.download__plans a').click();
  await plans(page);
  await close(visit);

  for (const [scheme, language] of [
    ['light', 'en'],
    ['dark', 'fa'],
  ]) {
    const desk = await open({ size: DESKTOP, scheme, language, folder: 'download' });
    await desk.page.goto(`${shopUrl}/download`);
    await desk.page.locator('.device').first().waitFor();
    await look(desk, `desktop-${scheme}-${language}`);
    await close(desk);
  }

  // Android alone, as a shop has it whose maker pays for nothing: one card, and nothing to choose
  mock.set('app', 'android');
  const free = await open({ folder: 'download', scheme: 'dark' });
  await free.page.goto(`${shopUrl}/download`);
  await free.page.locator('.device').first().waitFor();
  check((await free.page.locator('.device').count()) === 1, 'One device, one card');
  check((await free.page.locator('.download__about').count()) === 0, 'With one card there is nothing to choose');
  await look(free, 'phone-android-alone');

  // an app that is somewhere else: the bar leads there, and this page says that it has none
  mock.set('app', 'link');
  await free.page.goto(`${shopUrl}/download`);
  await free.page.locator('.status__title', { hasText: 'There is no app here yet' }).waitFor();
  check(
    (await free.page.locator('.top-link').getAttribute('href')) === mock.shop.appUrl,
    "The bar leads to the shop's own address for the app",
  );
  mock.set('app', 'none');
  await free.page.goto(shopUrl);
  await plans(free.page);
  check((await free.page.locator('.top-link').count()) === 0, 'A shop without an app says nothing of one');
  await close(free);
}

/** On the new ticket's page: the box, its files, and the button. */
const messageBox = (page) => page.locator('#message-text');
const sendButton = (page) => page.locator('shop-composer button[type=submit]');
const onTicket = (url) => onShop(url) && /^\/support\/[A-Z]{3}-\d{6}$/.test(url.pathname);

/** A photo as a phone takes it, some megabytes of it: drawn by the browser itself. */
async function largePhoto(page) {
  const content = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [3200, 2400];
    const drawing = canvas.getContext('2d');
    const noise = drawing.createImageData(canvas.width, canvas.height);
    for (let at = 0; at < noise.data.length; at += 65_536) crypto.getRandomValues(noise.data.subarray(at, at + 65_536));
    for (let at = 3; at < noise.data.length; at += 4) noise.data[at] = 255;
    drawing.putImageData(noise, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
  });
  return { name: 'photo.JPG', mimeType: 'image/jpeg', buffer: Buffer.from(content, 'base64') };
}

/** Support: the way in for a visitor, a question with its files, the number, the answer and its sign, closed and written on again. */
async function supportPages() {
  const visit = await open();
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);

  // a visitor is told where they write, and finds the shop's other address, before any sign-in
  await page.locator('.footer__link', { hasText: 'Support' }).click();
  await page.locator('.status__title', { hasText: 'Support' }).waitFor();
  check((await text(page, '.status__text')).startsWith('Sign in to write to Falcon VPN.'), 'A visitor is told whom they write to');
  const elsewhere = page.locator('shop-support-elsewhere a');
  check(
    (await elsewhere.getAttribute('href')) === 'https://example.com/support',
    "The shop's own support address stands beside the sign-in",
  );
  await look(visit);
  await page.locator('.status .button--primary').click();
  await continueAsSara(page);
  await page.locator('.status__title', { hasText: 'Need help?' }).waitFor();
  check(new URL(page.url()).pathname === '/support', 'The sign-in comes back to Support');
  await page.locator('.status .button--primary').click();
  await page.waitForURL(`${shopUrl}/support/new`);
  check((await text(page, '.support__about')).includes('answers you by email'), 'They are told that the answer comes by email too');

  // nothing to send yet: said at the box, which has the focus then
  await sendButton(page).click();
  await page.locator('#message-text-problem', { hasText: 'Write your message first.' }).waitFor();
  check(await messageBox(page).evaluate((box) => box === document.activeElement), 'The box that lacks its text has the focus');
  check((await messageBox(page).getAttribute('aria-invalid')) === 'true', 'and says so to a screen reader');

  // a premium code in the text: whoever reads it could use it
  const words = 'My code 1234 5678 9012 3456 7890 stopped.\nIt says that it has ended.';
  await messageBox(page).fill(words);
  await page.locator('.notice--warning', { hasText: 'premium code' }).waitFor();
  check((await text(page, '#message-text-problem')) === '', 'What was wrong is not said once the text changes');

  // files: one of a wrong kind is refused by its name; a photo of a phone goes smaller; one is taken away again
  const files = page.locator('#message-files');
  const rows = page.locator('shop-composer .files__item');
  await files.setInputFiles({ name: 'setup.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') });
  await page.locator('.composer__problem', { hasText: "setup.exe can't be sent." }).waitFor();
  const photo = await largePhoto(page);
  check(photo.buffer.length > 3_000_000, `The photo is a large one: ${photo.buffer.length}`);
  await files.setInputFiles([photo, { name: 'app.log', mimeType: 'text/plain', buffer: Buffer.from('connected\nlost\n') }]);
  await rows.nth(1).waitFor();
  await files.setInputFiles({ name: 'other.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await rows.nth(2).waitFor();
  await rows.nth(2).locator('.files__remove').click();
  await rows.nth(2).waitFor({ state: 'detached' });
  check((await rows.first().innerText()).includes('photo.jpg'), 'The photo goes as a smaller JPEG');
  await look(visit);

  // a refusal leaves everything where it was
  mock.set('tickets', 'too-many');
  await sendButton(page).click();
  await page.locator('shop-composer .notice--danger', { hasText: 'You have too many open requests.' }).waitFor();
  check((await messageBox(page).inputValue()) === words && (await rows.count()) === 2, 'A refused message stays, with its files');
  await look(visit);

  // a sign-in that ended meanwhile: they sign in again, and the text is still there
  mock.set('tickets', 'on');
  mock.act('end-sign-ins');
  await sendButton(page).click();
  await continueAsSara(page);
  await messageBox(page).waitFor();
  check((await messageBox(page).inputValue()) === words, 'The text is kept through a new sign-in');

  // sent, once also for a double click, and its number is there
  await files.setInputFiles([photo, { name: 'app.log', mimeType: 'text/plain', buffer: Buffer.from('connected\nlost\n') }]);
  await rows.nth(1).waitFor();
  const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/tickets'));
  await sendButton(page).dblclick();
  const size = (await sent).postDataBuffer().length;
  check((await (await sent).headerValue('accept-language')) === 'en', "The shop is told the page's language, which its mails speak");
  check(size < 6_000_000 && size < photo.buffer.length * 1.4, `The message is ${size} bytes`);
  await page.waitForURL(onTicket);
  const number = new URL(page.url()).pathname.split('/').pop();
  await page.locator('.notice--success', { hasText: 'Your message is sent. Falcon VPN answers you by email, and on this page.' }).waitFor();
  check((await text(page, '.ticket__facts')).includes(`Request ${number}`), 'Its number is told');
  check((await text(page, '.ticket__facts .pill')) === 'Waiting for an answer', 'It waits for an answer');
  check((await page.locator('.chat__message').count()) === 1, 'The message is there once');
  check((await text(page, '.chat__text')) === words, 'as it was typed, line by line');
  check((await text(page, '.ticket__subject')) === 'My code … stopped.', 'and its title has no code in it');

  // The shop has the word now: no empty box asks them to write again, and nothing closes what nobody has answered.
  const add = page.locator('button', { hasText: 'Add to your message' });
  await add.waitFor();
  check((await messageBox(page).count()) === 0, 'The box is folded while the shop has still to answer');
  const closeButton = page.locator('.support__foot button', { hasText: 'My problem is solved' });
  check((await closeButton.count()) === 0, 'What nobody has answered is not closed');
  await look(visit);
  await add.click();
  await messageBox(page).waitFor();
  check(await messageBox(page).evaluate((box) => box === document.activeElement), 'Opened, the box has the focus');
  check((await messageBox(page).inputValue()) === '', 'and is empty');
  await messageBox(page).fill('What I forgot');
  await page.reload();
  await messageBox(page).waitFor();
  check((await messageBox(page).inputValue()) === 'What I forgot', 'What they began to add is there again, with its box');
  await messageBox(page).fill('');

  // a picture opens here; any other file is saved
  await page.locator('.files__open', { hasText: 'photo.jpg' }).click();
  await pictureLoads(page.locator('.viewer__picture'));
  await look(visit);
  await page.keyboard.press('Escape');
  await page.locator('.viewer__picture').waitFor({ state: 'detached' });
  const download = page.waitForEvent('download');
  await page.locator('.files__open', { hasText: 'app.log' }).click();
  check((await download).suggestedFilename() === 'app.log', 'A log is saved by its name');

  // the shop answers: a sign on every page, and in the menu; it is gone once the answer is read
  mock.act('answer-tickets');
  await page.goto(shopUrl);
  await page.locator('.top-bar__who .dot').waitFor();
  const account = page.locator('.menu__trigger', { has: page.locator('.avatar') });
  check((await account.getAttribute('aria-label')) === 'Your account, with a new answer', 'The sign is said aloud too');
  await account.click();
  await page.locator('.menu__item', { hasText: 'New answer' }).click();
  await page.locator('a.order-row .pill', { hasText: 'New answer' }).waitFor();
  await look(visit);
  await page.locator('a.order-row').click();
  await page.locator('.chat__message').nth(1).waitFor();
  check((await text(page, '.chat__message:nth-child(2) .chat__name')) === 'Falcon VPN', "The answer has the shop's name");
  check((await text(page, '.chat__message:nth-child(1) .chat__name')) === 'You', 'and the question is "You"');
  await page.locator('.top-bar__who .dot').waitFor({ state: 'detached' });
  await look(visit);

  // an answer that comes while the tab is in the background is there when they come back
  await messageBox(page).fill('It works, thank you. One more thing.');
  await sendButton(page).click();
  await page.locator('.chat__message').nth(2).waitFor();
  check((await text(page, '.ticket__facts .pill')) === 'Waiting for an answer', 'A new message waits again');
  mock.act('answer-tickets');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('.chat__message').nth(3).waitFor();

  // closed by its customer once they have read all of it, and opened again by a new message
  await messageBox(page).fill('That is all.');
  await sendButton(page).click();
  await page.locator('.chat__message').nth(4).waitFor();
  mock.act('answer-tickets');
  await closeButton.click();
  await page.locator('.ticket__notice', { hasText: 'A new answer came in meanwhile.' }).waitFor();
  check((await page.locator('.chat__message').count()) === 6, 'An answer that came meanwhile is shown, and the ticket stays open');
  await look(visit);
  await closeButton.click();
  await page.locator('.ticket__facts .pill', { hasText: 'Closed' }).waitFor();
  check((await page.locator('.ticket__notice').count()) === 0, 'Read, it is closed');
  check((await text(page, '.composer__closed')).startsWith('This request is closed.'), 'A closed one says how it goes on');
  await look(visit);
  await messageBox(page).fill('It stopped again.');
  await sendButton(page).click();
  await page.locator('.ticket__facts .pill', { hasText: 'Waiting for an answer' }).waitFor();

  // about an order: the way there is on its page, and back to it on the ticket
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.locator('.order__back a', { hasText: 'Get help with this order' }).click();
  // chosen for them, among what they bought, and theirs to change: nobody has to type a code to say which one
  const order = page.locator('#about-order');
  await order.locator('option[selected], option:checked', { hasText: 'Premium · 1 month' }).waitFor({ state: 'attached' });
  check((await order.locator('option').first().innerText()) === 'Something else', 'It can be about something else');
  await look(visit);
  await messageBox(page).fill('I paid, and it still waits.');
  await sendButton(page).click();
  await page.waitForURL(onTicket);
  await page.locator('.ticket__facts .link').click();
  await page.waitForURL(/\/orders\//);

  // Back from a new ticket leads to where they came from, not to an empty box
  await page.goBack();
  await page.waitForURL(onTicket);
  await page.goBack();
  await page.waitForURL(/\/orders\//);

  // an address of nobody's ticket, and a service that is away
  await page.goto(`${shopUrl}/support/ABC-123456`);
  await page.locator('.status__title', { hasText: "We can't find this request" }).waitFor();
  mock.set('tickets', 'away');
  await page.goto(`${shopUrl}/support`);
  await page.locator('.status__title', { hasText: "We can't show your requests right now" }).waitFor();
  await look(visit);

  // a shop that helps elsewhere: its own address alone, in the footer too; what was written stays to be read
  mock.set('tickets', 'off');
  await page.goto(`${shopUrl}/support`);
  await page.locator('a.order-row').first().waitFor();
  check((await page.locator('.support__head .button').count()) === 0, 'A shop that takes no new ticket offers none');
  await page.goto(`${shopUrl}/support/new`);
  await page.locator('.status__text', { hasText: 'Falcon VPN has its own support.' }).waitFor();
  check((await text(page, 'shop-support-elsewhere')) === 'Contact Falcon VPN', 'and leads there by one button');
  const footer = page.locator('.footer__link', { hasText: 'Support' });
  check((await footer.getAttribute('href')) === 'https://example.com/support', 'The footer leads to its own address');

  // nor is a closed one opened again there: whoever helps elsewhere would not see it
  mock.act('close-tickets');
  await page.goto(`${shopUrl}/support`);
  await page.locator('a.order-row').first().click();
  await page.locator('.composer__closed', { hasText: 'The shop takes no new requests here now.' }).waitFor();
  check((await page.locator('shop-composer').count()) === 0, 'A closed ticket has no box while the shop helps elsewhere');
  await look(visit);
  await close(visit, { expect: [refusal(401), refusal(400), refusal(404), refusal(409), refusal(503)] });
}

async function anotherBrand() {
  // a shop with a long name, a pale colour, an icon that does not load, one product and one currency
  mock.shop.name = 'Sunny Mountain Private Network';
  mock.shop.color = '#ffd43b';
  mock.shop.iconUrl = `${mock.url}/no-such-icon.png`;
  mock.shop.currencies = ['EUR'];
  mock.shop.products = mock.shop.products.slice(0, 1);
  mock.shop.termsOfUseUrl = null;
  mock.shop.privacyPolicyUrl = 'javascript:alert(1)';
  mock.shop.supportUrl = 'mailto:help@example.com';

  for (const scheme of ['light', 'dark']) {
    const visit = await open({ scheme, folder: 'another-brand' });
    const { page } = visit;
    await page.goto(shopUrl);
    await plans(page);
    await page.locator('.brand-mark--letter').waitFor();
    check((await text(page, '.brand-mark')) === 'S', 'An icon that does not load gives way to the letter');
    check((await text(page, '.plans__title')) === 'Premium', "With one product the page is under the product's name");
    check((await page.locator('.segmented').count()) === 0, 'One currency: no switch');
    check((await page.locator('.footer__link').count()) === 1, 'Only a link the page may use shows: not a missing one, not a script');
    await look(visit, `plans-${scheme}`);
    await page.locator('a.term__action').first().click();
    await page.locator('.pay__button').waitFor();
    await look(visit, `checkout-${scheme}`);
    // signed in, the top bar is at its fullest: the long name gives way, the page stays as wide as the screen
    await signIn(page);
    check((await text(page, '.brand__name')) === 'Sunny Mountain Private Network', 'The whole name is there for a screen reader');
    await look(visit, `checkout-signed-in-${scheme}`);
    await close(visit, { expect: [refusal(404)] });
  }
}

// --- a shop's design ---------------------------------------------------------------------------------------------------

/** Serves a design in the place of the build's empty one, as a host of the shop's would. */
const withDesign = (context, settings) => context.route('**/shop.design.json', (route) => route.fulfill({ json: { format: 1, settings } }));

const rootAttribute = (page, name) => page.evaluate((attribute) => document.documentElement.getAttribute(attribute), name);
const rootToken = (page, name) => page.evaluate((token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim(), name);

/** The dark look is written twice in tokens.css, for the system's and for a shop that keeps to it: the same lines. */
function darkLookIsOne() {
  const tokens = readFileSync(here('../src/theme/tokens.css'), 'utf8');
  const bySystem = /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-mode='light'\]\) \{([^}]*)\}/.exec(tokens)?.[1];
  const byShop = /\n:root\[data-mode='dark'\] \{([^}]*--shop-page:[^}]*)\}/.exec(tokens)?.[1];
  const lines = (block) =>
    (block ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  check(lines(bySystem).length > 10, "tokens.css has the dark look for a visitor's system");
  check(
    JSON.stringify(lines(bySystem)) === JSON.stringify(lines(byShop)),
    'The two blocks of the dark look in tokens.css are the same lines',
  );
}

async function designedLooks() {
  darkLookIsOne();

  // the other ready-made looks, in both systems: each its own surfaces and corners, the brand's colour still readable on them
  for (const [preset, corner] of [
    ['soft', '28px'],
    ['sharp', '4px'],
    ['paper', '10px'],
  ]) {
    for (const scheme of ['light', 'dark']) {
      const visit = await open({ scheme, folder: 'design' });
      const { page } = visit;
      await withDesign(visit.context, { 'theme.preset': preset });
      await page.goto(shopUrl);
      await plans(page);
      check((await rootAttribute(page, 'data-theme')) === preset, "The look is on the page's root, where the styles read it");
      check((await rootToken(page, '--shop-radius-l')) === corner, `The look ${preset} has its own corners`);
      await look(visit, `${preset}-plans-${scheme}`);
      await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
      await page.locator('.pay__button').waitFor();
      await look(visit, `${preset}-checkout-${scheme}`);
      await close(visit);
    }
  }

  // a shop that keeps to one look, in a system of the other
  for (const [mode, scheme] of [
    ['dark', 'light'],
    ['light', 'dark'],
  ]) {
    const visit = await open({ scheme, folder: 'design' });
    visit.shows = mode;
    const { page } = visit;
    await withDesign(visit.context, { 'theme.mode': mode });
    await page.goto(shopUrl);
    await plans(page);
    check((await rootAttribute(page, 'data-mode')) === mode, `The shop is always ${mode}`);
    const bars = await page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => meta.content));
    check(bars.length === 2 && bars[0] === bars[1], `The browser's bars take the one look's colour in either system: ${bars.join(', ')}`);
    await look(visit, `always-${mode}-plans`);
    await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
    await page.locator('.pay__button').waitFor();
    await look(visit, `always-${mode}-checkout`);
    await close(visit);
  }

  // an icon for dark pages shows where the shop is always dark, and the tab's keeps to the system, as the tab strip does
  mock.set('icon', 'two');
  {
    const visit = await open({ scheme: 'light' });
    visit.shows = 'dark';
    const { page } = visit;
    await withDesign(visit.context, { 'theme.mode': 'dark' });
    await page.goto(shopUrl);
    await plans(page);
    const mark = page.locator('.brand-mark__image');
    await pictureLoads(mark);
    check(
      (await mark.evaluate((image) => image.currentSrc)).includes('/icons/dark'),
      'A shop that is always dark shows its icon for dark pages',
    );
    const tab = await page.evaluate(() => document.querySelector('link[rel="icon"]')?.getAttribute('href') ?? '');
    check(tab.includes('/icons/light'), `The tab's icon goes by the system, which is light: ${tab}`);
    await close(visit);
  }

  // what a later build's design holds, and what is no design at all: the default look, and a shop that sells
  for (const body of [
    JSON.stringify({ format: 9, settings: { 'theme.preset': 'neon', 'theme.mode': 7, 'plans.columns': 3 } }),
    'no design',
    '[]',
  ]) {
    const visit = await open();
    const { page } = visit;
    await visit.context.route('**/shop.design.json', (route) => route.fulfill({ contentType: 'application/json', body }));
    await page.goto(shopUrl);
    await plans(page);
    check(
      (await rootAttribute(page, 'data-theme')) === null && (await rootAttribute(page, 'data-mode')) === null,
      'The default look stands',
    );
    await close(visit);
  }

  // a design that does not come: the shop waits three seconds for it, and then shows in the default look
  {
    const visit = await open();
    const { page } = visit;
    await visit.context.route('**/shop.design.json', () => undefined);
    const started = Date.now();
    await page.goto(shopUrl);
    await plans(page);
    check(Date.now() - started < 6000, 'A design that does not come keeps nobody from the plans');
    await close(visit);
  }

  // a page that carries its design, as one that a service wrote for its shop: no file is asked for
  const carrying = await startStatic({
    port: Number(new URL(shopUrl).port) + 8,
    design: { format: 1, settings: { 'theme.preset': 'soft' }, note: '</script><script>window.__ran = true</script>' },
  });
  try {
    const visit = await open();
    const { page } = visit;
    let asked = false;
    await visit.context.route('**/shop.design.json', (route) => {
      asked = true;
      return route.fulfill({ json: {} });
    });
    await page.goto(carrying.url);
    await plans(page);
    check((await rootAttribute(page, 'data-theme')) === 'soft', 'The design in the page itself is the one that shows');
    check(!asked, 'A page that carries its design asks for no file');
    check((await page.evaluate(() => window.__ran)) === undefined, 'Nothing in a design runs');
    await close(visit, { elsewhere: [new RegExp(`^${carrying.url}/`)] });
  } finally {
    await carrying.close();
  }
}

/** What a design sets apart from its look: the corners, the font, the words on the featured plan, the code's box. */
async function designedDetails() {
  const cornerOf = (page, selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).borderTopLeftRadius);

  // corners of the design's own, whatever its look has
  for (const [settings, card, label, name] of [
    [{ 'theme.corners': 'square' }, '0px', '0px', 'corners-square'],
    [{ 'theme.preset': 'sharp', 'theme.corners': 'round' }, '32px', '999px', 'corners-round-on-sharp'],
    [{ 'theme.preset': 'soft', 'theme.corners': 'rounded' }, '20px', '999px', 'corners-rounded-on-soft'],
  ]) {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, settings);
    await page.goto(shopUrl);
    await plans(page);
    check((await rootAttribute(page, 'data-corners')) === settings['theme.corners'], "The corners are on the page's root");
    check((await cornerOf(page, '.term')) === card, `A card has the design's corners, whatever its look has (${name})`);
    check((await cornerOf(page, '.term__badge')) === label, `and a label follows them (${name})`);
    await look(visit, name);
    await close(visit);
  }

  // the device's own serif: nothing is fetched for it (a visit that asks another site for something fails as it ends)
  for (const variant of [
    { size: PHONE, scheme: 'light', name: 'serif-phone' },
    { size: DESKTOP, scheme: 'dark', name: 'serif-desktop-dark' },
    { size: PHONE, scheme: 'light', language: 'fa', name: 'serif-phone-fa' },
  ]) {
    const { name, ...options } = variant;
    const visit = await open({ ...options, folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'theme.preset': 'paper', 'theme.font': 'serif' });
    await page.goto(shopUrl);
    await plans(page);
    check((await rootAttribute(page, 'data-font')) === 'serif', "The font is on the page's root");
    const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    check(font.startsWith('ui-serif'), `The page is set in the device's serif: ${font}`);
    const figures = await page
      .locator('.price')
      .first()
      .evaluate((element) => getComputedStyle(element).fontVariantNumeric);
    check(figures.includes('lining-nums'), `A price keeps figures that stand on the line: ${figures}`);
    await look(visit, `${name}-plans`);
    await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
    await page.locator('.pay__button').waitFor();
    await look(visit, `${name}-checkout`);
    await close(visit);
  }

  // the words on the featured plan: other ones, or none, with the plan still set apart by its line
  for (const [option, words] of [
    ['recommended', 'Recommended'],
    ['none', null],
  ]) {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'plans.badge': option });
    await page.goto(shopUrl);
    await plans(page);
    const featured = page.locator('.term--featured').first();
    await featured.waitFor();
    if (words) check((await featured.locator('.term__badge').innerText()) === words, `The featured plan says "${words}"`);
    else check((await page.locator('.term__badge').count()) === 0, 'A design that wants no words on the featured plan has none');
    await look(visit, `badge-${option}`);
    await close(visit);
  }

  // the shop's own first language: for a visitor whose first language the shop does not speak, and for no other
  for (const [locale, shown] of [
    ['ku', 'fa'],
    ['de-DE', 'de'],
  ]) {
    const visit = await open({ folder: 'design', locale });
    const { page } = visit;
    await withDesign(visit.context, { 'languages.first': 'fa' });
    await page.goto(shopUrl);
    await plans(page);
    const spoken = await page.evaluate(() => `${document.documentElement.lang} ${document.documentElement.dir}`);
    check(
      spoken === `${shown} ${shown === 'fa' ? 'rtl' : 'ltr'}`,
      `A visitor whose browser speaks ${locale} first finds the shop in ${shown}: ${spoken}`,
    );
    if (shown === 'fa') await look(visit, 'first-language');
    await close(visit);
  }
  {
    // without it, a browser's own list decides, and English where the shop speaks none of it
    const visit = await open({ locale: 'ku' });
    await visit.page.goto(shopUrl);
    await plans(visit.page);
    check(
      (await visit.page.evaluate(() => document.documentElement.lang)) === 'en',
      'A shop that names no first language is English to who it has no language for',
    );
    await close(visit);
  }

  // the code's box behind a link: there for who has a code, and no invitation to go and look for one
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'checkout.code_box': 'link' });
    await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
    await page.locator('.pay__button').waitFor();
    check((await page.locator('#promo').count()) === 0, 'The checkout shows no box for a code');
    const ask = page.locator('.promo__ask');
    check((await ask.innerText()) === 'Have a promotion code?', 'but a link for who has one');
    await look(visit, 'code-behind-link');
    await ask.click();
    await page.locator('#promo').waitFor();
    await page.waitForFunction(() => document.activeElement?.id === 'promo');
    await page.keyboard.type('WELCOME');
    await page.keyboard.press('Enter');
    await page.locator('.notice--success').waitFor();
    check(
      (await text(page, '.totals__row--total .price')) === '$4.50',
      'The link opens the box with the keyboard in it: a code typed there counts',
    );
    await look(visit, 'code-behind-link-applied');
    await page.locator('.promo__remove').click();
    await page.locator('.notice--success').waitFor({ state: 'detached' });
    check((await page.locator('#promo').count()) === 1, 'The box stays once it is open, also with its code taken off');
    await close(visit);
  }

  // who comes with a code finds the box open
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'checkout.code_box': 'link' });
    await page.goto(`${shopUrl}/checkout/${termOf('Premium', 3)}?promo=WELCOME`);
    await page.locator('.notice--success').waitFor();
    check((await page.locator('#promo').inputValue()) === 'WELCOME', 'A code in the address opens the box by itself');
    check((await page.locator('.promo__ask').count()) === 0, 'and no link asks for one');
    check((await text(page, '.totals__row--total .price')) === '$12.15', 'The code in the address is applied');
    await close(visit);
  }
}

/** A second colour of a design's own, and a header without the shop's name. */
async function accentAndHeader() {
  const styleOf = (page, selector, property) =>
    page
      .locator(selector)
      .first()
      .evaluate((element, name) => getComputedStyle(element)[name], property);

  // an accent: the featured plan's line and label and an offer's label take it, and the button that buys stays the shop's own
  for (const scheme of ['light', 'dark']) {
    const visit = await open({ scheme, folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'theme.accent': '#e8590c' });
    await page.goto(shopUrl);
    await plans(page);
    check((await styleOf(page, '.term__badge', 'backgroundColor')) === 'rgb(232, 89, 12)', "The featured plan's label is the accent");
    const line = await styleOf(page, '.term--featured', 'borderTopColor');
    const brandLine = await rootToken(page, scheme === 'dark' ? '--shop-ink-dark' : '--shop-ink-light');
    check(line !== (await styleOf(page, '.term--featured .button--primary', 'backgroundColor')), "Its line is not the brand's any more");
    check((await rootToken(page, `--shop-accent-ink-${scheme}`)) !== brandLine, 'The accent has a text colour of its own, made to read');
    check(
      (await styleOf(page, '.term--featured .button--primary', 'backgroundColor')) ===
        (await styleOf(page, '.brand-mark', 'backgroundColor')),
      "The button that buys keeps the shop's own colour",
    );
    await look(visit, `accent-plans-${scheme}`);
    await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
    await page.locator('.pay__button').waitFor();
    await look(visit, `accent-checkout-${scheme}`);
    await close(visit);
  }

  // a pale accent and a very dark one still read, in a look of other surfaces; what is no colour is no accent
  for (const [accent, preset, scheme] of [
    ['#ffd43b', 'paper', 'light'],
    ['#0a2540', 'sharp', 'dark'],
  ]) {
    const visit = await open({ scheme, folder: 'design' });
    await withDesign(visit.context, { 'theme.accent': accent, 'theme.preset': preset });
    await visit.page.goto(shopUrl);
    await plans(visit.page);
    await look(visit, `accent-${preset}-${scheme}`);
    await close(visit);
  }
  {
    const visit = await open();
    const { page } = visit;
    await withDesign(visit.context, { 'theme.accent': 'red; background: url(x)' });
    await page.goto(shopUrl);
    await plans(page);
    check(
      (await rootToken(page, '--shop-accent-fill-light')) === (await rootToken(page, '--shop-fill-light')),
      'What is no colour is no accent',
    );
    await close(visit);
  }

  // the shop's name: left out of the bar where its design says so and it has an icon, and always there without one
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'header.name': false });
    await page.goto(shopUrl);
    await plans(page);
    check(
      (await text(page, '.brand__name')) === 'Falcon VPN',
      'A shop without an icon keeps its name in the bar, whatever its design says',
    );
    await close(visit);
  }
  mock.set('icon', 'one');
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'header.name': false });
    await page.goto(shopUrl);
    await plans(page);
    await pictureLoads(page.locator('.brand-mark__image'));
    check((await page.locator('.brand__name').count()) === 0, 'A shop with an icon can leave its name out of the bar');
    check(
      (await page.locator('a.brand').getAttribute('aria-label')) === 'Falcon VPN',
      'and the link still says it to who does not see the icon',
    );
    await look(visit, 'header-without-name');
    await close(visit);
  }

  // the brand in the bar's middle: there on a wide screen, and on a phone beside the bar's links, with nothing over anything
  {
    const visit = await open({ size: DESKTOP, folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'header.layout': 'center' });
    await page.goto(shopUrl);
    await plans(page);
    await pictureLoads(page.locator('.brand-mark__image'));
    const off = await page.evaluate(() => {
      const middle = (box) => (box.left + box.right) / 2;
      const bar = document.querySelector('.top-bar__inner').getBoundingClientRect();
      return Math.abs(middle(document.querySelector('.brand').getBoundingClientRect()) - middle(bar));
    });
    check(off <= 1, `On a wide screen the brand stands in the middle of the bar: it is ${off} px from it`);
    await look(visit, 'header-center');
    await close(visit);
  }
  for (const language of ['en', 'fa']) {
    const visit = await open({ language, folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'header.layout': 'center' });
    await page.goto(shopUrl);
    await plans(page);
    await pictureLoads(page.locator('.brand-mark__image'));
    const apart = await page.evaluate(() => {
      const brand = document.querySelector('.brand').getBoundingClientRect();
      const links = document.querySelector('.top-bar__actions').getBoundingClientRect();
      return brand.right <= links.left + 0.5 || links.right <= brand.left + 0.5;
    });
    check(apart, `On a phone the brand stands beside the bar's links, in ${language} too`);
    const higher = await page.evaluate(() => {
      const bar = document.querySelector('.top-bar__inner');
      return bar.getBoundingClientRect().height - Number.parseFloat(getComputedStyle(bar).minBlockSize);
    });
    check(higher < 0.5, `and the bar is no higher for it: none of its links goes on to a second line (${higher} px)`);
    await look(visit, language === 'en' ? 'header-center-phone' : 'header-center-phone-fa');
    await close(visit);
  }
}

/** How a design shows prices: the price a month first, and what a longer length saves against the shortest one. */
async function designedPrices() {
  const card = (page, months) => page.locator('.product', { hasText: 'Premium' }).first().locator('.term').nth(months);

  // the price a month leads, set large in its own sentence; what is paid stands under it, with the price it is shown against
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'plans.price': 'monthly' });
    await page.goto(shopUrl);
    await plans(page);
    const [one, , twelve] = [card(page, 0), card(page, 1), card(page, 2)];
    check((await text(twelve, '.term__lead')) === '$2.80 a month', 'A length leads with what it costs a month');
    check((await text(twelve, '.term__lead .price')) === '$2.80', 'with the price itself set large');
    const under = await text(twelve, '.term__monthly');
    check(
      under.includes('You pay $33.60 for 12 months') && under.includes('$42.00'),
      `What is paid, and for how long, stands under it, with the price before: ${under}`,
    );
    check((await text(one, '.term__lead')) === '$5.00 a month', "One month's price is its price a month");
    check(!(await one.locator('.term__monthly').isVisible()), 'and nothing more is said under it');
    await look(visit, 'price-monthly');
    await close(visit);
  }

  // what a longer length saves a month against the shortest one, in whole per cent
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'plans.saving': 'percent' });
    await page.goto(shopUrl);
    await plans(page);
    check((await card(page, 0).locator('.pill--success').count()) === 0, 'The shortest length saves nothing against itself');
    check((await text(card(page, 1), '.pill--success')) === 'Save 10%', 'Three months at $4.50 a month save 10% against $5.00');
    check(
      (await text(card(page, 2), '.pill--success')) === 'Save 30%',
      "Twelve months save 30% by the list's prices: the offer on them, which would make it 44% today, is no part of it",
    );
    const family = page.locator('.product', { hasText: 'Family' }).first();
    check((await text(family, '.pill--success')) === 'Save 22%', '$7.00 a month against $9.00 is 22%, never rounded up');
    const notes = await page.locator('.product__note').allInnerTexts();
    check(
      notes.filter((note) => note === 'Savings are compared with buying 1 month at a time.').length === 2,
      `Each product says what its savings are against: ${notes.join(' | ')}`,
    );
    await look(visit, 'saving');
    await close(visit);
  }

  // an offer that adds months: the price a month is over all of them, and the card says how many what is paid is for
  mock.shop.launch.months = 3;
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'plans.price': 'monthly', 'plans.saving': 'percent' });
    await page.goto(shopUrl);
    await plans(page);
    const twelve = card(page, 2);
    check((await text(twelve, '.term__lead')) === '$2.24 a month', 'With three months more, $33.60 is $2.24 a month');
    check((await text(twelve, '.term__monthly')).includes('You pay $33.60 for 15 months'), 'and the card says that it is for 15 months');
    check((await text(twelve, '.pill--success')) === 'Save 30%', 'The saving stays what the list gives: the offer adds nothing to it');
    await look(visit, 'price-monthly-months-more');
    await close(visit);
  }
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'plans.layout': 'rows', 'plans.price': 'monthly' });
    await page.goto(shopUrl);
    await page.locator('.row__action').first().waitFor();
    const premium = page.locator('.row', { hasText: 'Premium' }).first();
    check((await text(premium, '.row__lead')) === 'From $2.24 a month', 'A line leads with the same price a month');
    check((await text(premium, '.row__detail')) === 'You pay $33.60 for 15 months', 'and names the months that it is over');
    await close(visit);
  }
  mock.shop.launch.months = 0;

  // "Best value" stands only where it is true: a featured length that costs more a month than another is recommended
  {
    const [, three, twelve] = mock.shop.products[0].terms;
    three.isFeatured = true;
    twelve.isFeatured = false;
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await page.goto(shopUrl);
    await plans(page);
    check(
      (await text(card(page, 1), '.term__badge')) === 'Recommended',
      'A featured length that is not the cheapest a month is recommended, and not called the best value',
    );
    check(
      (await text(page.locator('.product', { hasText: 'Family' }).first(), '.term__badge')) === 'Best value',
      'The cheapest one keeps the words',
    );
    await look(visit, 'badge-where-it-is-true');
    await close(visit);
  }

  // both, on a desktop, dark, and in Persian; and as lines, which lead with the least that a length costs a month
  for (const variant of [
    { size: DESKTOP, scheme: 'dark', name: 'price-monthly-saving-desktop-dark' },
    { size: PHONE, scheme: 'light', language: 'fa', name: 'price-monthly-saving-fa' },
  ]) {
    const { name, ...options } = variant;
    const visit = await open({ ...options, folder: 'design' });
    await withDesign(visit.context, { 'plans.price': 'monthly', 'plans.saving': 'percent' });
    await visit.page.goto(shopUrl);
    await plans(visit.page);
    await look(visit, name);
    await close(visit);
  }
  {
    const visit = await open({ folder: 'design' });
    const { page } = visit;
    await withDesign(visit.context, { 'plans.layout': 'rows', 'plans.price': 'monthly' });
    await page.goto(shopUrl);
    await page.locator('.row__action').first().waitFor();
    const premium = page.locator('.row', { hasText: 'Premium' }).first();
    check((await text(premium, '.row__lead')) === 'From $2.80 a month', 'A line leads with the least that a length costs a month');
    check(
      (await text(premium, '.row__detail')) === 'You pay $33.60 for 12 months',
      'and says under it what is paid, and for how long, as a card does',
    );
    await look(visit, 'price-monthly-rows');
    await close(visit);
  }
}

/** A promotion code in a link, as a seller hands one out: it goes with the visitor from the plans to the checkout. */
async function codeInALink() {
  const visit = await open();
  const { page } = visit;
  await page.goto(`${shopUrl}/?promo=WELCOME`);
  await plans(page);
  check(
    (await text(page, '.plans__promo')) === 'Your code WELCOME is checked at the checkout.',
    'The plans say that the code of the link goes along, and nothing of what it gives: the checkout finds that out',
  );
  await look(visit, 'plans-with-a-code');
  await page.locator('a.term__action').first().click();
  await page.waitForURL(/\/checkout\//);
  await page.locator('.notice--success').waitFor();
  check((await text(page, '.promo__outcome')).includes('The code WELCOME is applied.'), 'The checkout applies it without a word typed');
  check((await text(page, '.totals__row--total .price')) === '$4.50', "and the price is the code's");

  // the way back to the plans keeps it, and a code that is taken off is gone from there too
  await page.locator('.pay__back').click();
  await plans(page);
  check(new URL(page.url()).searchParams.get('promo') === 'WELCOME', 'Another plan is chosen with the code still there');
  await page.locator('a.term__action').first().click();
  await page.locator('.notice--success').waitFor();
  await page.locator('.promo__remove').click();
  await page.locator('.notice--success').waitFor({ state: 'detached' });
  await page.locator('.pay__back').click();
  await plans(page);
  check((await page.locator('.plans__promo').count()) === 0, 'A code that was taken off goes back to no plan');
  await close(visit);

  // through a line and the product's own page, in a shop that shows its products as lines
  {
    const other = await open();
    await withDesign(other.context, { 'plans.layout': 'rows' });
    await other.page.goto(`${shopUrl}/?promo=WELCOME`);
    await other.page.locator('.row', { hasText: 'Premium' }).first().locator('.row__action').click();
    await other.page.waitForURL(/\/products\//);
    await plans(other.page);
    check((await other.page.locator('.plans__promo').count()) === 1, "A product's own page says of the code too");
    await other.page.locator('a.term__action').first().click();
    await other.page.locator('.notice--success').waitFor();
    check((await text(other.page, '.totals__row--total .price')) === '$4.50', 'and its checkout applies it');
    await close(other);
  }

  // What a link carries is anybody's words: only what looks like a code is said on the shop's first page, and carried on.
  for (const words of ['Call 0900 123 456 now', '<b>x</b>', 'A'.repeat(41), 'AB', 'A--B', '😀'.repeat(40)]) {
    const other = await open();
    await other.page.goto(`${shopUrl}/?promo=${encodeURIComponent(words)}`);
    await plans(other.page);
    check((await other.page.locator('.plans__promo').count()) === 0, `"${words.slice(0, 24)}" is no code, and nothing is said of it`);
    const href = await other.page.locator('a.term__action').first().getAttribute('href');
    check(!href.includes('promo'), 'nor does it go along to the checkout');
    await close(other);
  }

  // a link that names its code twice, as a mailing tool makes of one: the first counts, and the shop still sells
  {
    const other = await open();
    await other.page.goto(`${shopUrl}/?promo=WELCOME&promo=OTHER`);
    await plans(other.page);
    check((await text(other.page, '.plans__promo')).includes('WELCOME'), 'Of a code named twice, the first is taken');
    await other.page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}?promo=WELCOME&promo=OTHER`);
    await other.page.locator('.notice--success').waitFor();
    check((await text(other.page, '.totals__row--total .price')) === '$4.50', 'and the checkout applies it');
    await close(other);
  }
}

/** A shop with many products, as lines: each leads to its own page, or straight to the checkout. */
async function plansAsRows() {
  const more = (id, name, description, terms) => ({
    productId: `01a28bb9-d0a1-7c11-9a01-3f5b8e2c4${id}0`,
    name,
    nameTranslations: {},
    description,
    descriptionTranslations: {},
    terms: terms.map(([months, usd], index) => ({
      termId: `01a28bb9-d0a1-7c11-9a01-3f5b8e2c4${id}${index + 1}`,
      months,
      isFeatured: false,
      list: { USD: usd, EUR: Math.round(usd * 92) / 100 },
    })),
  });
  const longList = () =>
    mock.shop.products.push(
      more('e3', 'Travel', 'One month on up to 3 devices.', [[1, 4]]),
      more('e4', 'Streaming', 'The locations that streaming works best from.', [
        [1, 6],
        [6, 30],
        [12, 54],
      ]),
      more('e5', 'Team 25', 'One code for a team of up to 25 devices.', [
        [1, 19],
        [12, 180],
      ]),
      more('e6', 'Router', 'One router, and every device behind it.', [
        [12, 60],
        [24, 99],
      ]),
    );

  longList();
  const visit = await open({ folder: 'design' });
  const { page } = visit;
  await withDesign(visit.context, { 'plans.layout': 'rows' });
  await page.goto(shopUrl);
  await page.locator('.row__action').first().waitFor();
  check((await page.locator('.row').count()) === 6, 'Every product is a line');
  check((await page.locator('.term').count()) === 0, 'No cards beside the lines');
  const premium = page.locator('.row', { hasText: 'Premium' }).first();
  check(
    (await premium.locator('.row__lead').innerText()) === 'From $5.00',
    "A line says the least that one of the product's lengths costs",
  );
  check((await premium.locator('.row__detail').innerText()) === '1 month', 'and the length that this is the price of');
  const travel = page.locator('.row', { hasText: 'Travel' });
  check((await travel.locator('.row__lead').innerText()) === '$4.00', 'A product of one length says its price, with no "from"');
  await look(visit, 'rows-plans');

  // a line leads to the product's own page: its lengths as cards, and the way back
  await premium.locator('.row__action').click();
  await page.waitForURL(/\/products\//);
  await plans(page);
  check((await text(page, '.plans__title')) === 'Premium', "A product's page is under its name");
  check((await page.locator('.term').count()) === 3, 'with its lengths as cards');
  await look(visit, 'rows-product');
  await page.locator('.plans__back a').click();
  await page.locator('.row__action').first().waitFor();

  // a product of one length leads straight to the checkout
  await travel.locator('.row__action').click();
  await page.waitForURL(/\/checkout\//);
  await page.locator('.pay__button').waitFor();
  check((await text(page, '.summary__product')) === 'Travel', 'A product of one length goes straight to its checkout');

  // a product that the shop does not sell: an old link
  await page.goto(`${shopUrl}/products/01a28bb9-d0a1-7c11-9a01-3f5b8e2c4fff`);
  await page.locator('.status__title').waitFor();
  check((await page.locator('.term, .row').count()) === 0, 'A product that is not there has no plans: the page says that it leads nowhere');
  await close(visit);

  // the lines at a desktop's width, dark, and in Persian
  for (const variant of [
    { size: DESKTOP, scheme: 'dark', folder: 'design', name: 'rows-desktop-dark' },
    { size: PHONE, scheme: 'light', language: 'fa', folder: 'design', name: 'rows-phone-fa' },
  ]) {
    const { name, ...options } = variant;
    const other = await open(options);
    await withDesign(other.context, { 'plans.layout': 'rows', 'theme.preset': 'soft' });
    await other.page.goto(shopUrl);
    await other.page.locator('.row__action').first().waitFor();
    await look(other, name);
    await close(other);
  }
}

async function plansUnderASwitch() {
  const more = (id, name, terms) => ({
    productId: `01a28bb9-d0a1-7c11-9a01-3f5b8e2c4${id}0`,
    name,
    nameTranslations: {},
    description: `${name}, as a walk sells it.`,
    descriptionTranslations: {},
    terms: terms.map(([months, usd], index) => ({
      termId: `01a28bb9-d0a1-7c11-9a01-3f5b8e2c4${id}${index + 1}`,
      months,
      isFeatured: false,
      list: { USD: usd, EUR: Math.round(usd * 92) / 100 },
    })),
  });
  const lengths = (page) => page.locator('.plans__periods .segmented__label').allInnerTexts();
  const shownLength = (page) => page.locator('.plans__periods .segmented__input:checked + .segmented__label').innerText();
  const chooseLength = (page, words) => page.locator('.plans__periods .segmented__option', { hasText: words }).locator('input').check();
  const card = (page, name) => page.locator('.term', { has: page.locator('.term__product', { hasText: name }) });
  const priceOf = (page, name) => card(page, name).locator('.term__price .price').innerText();

  const visit = await open({ folder: 'design' });
  const { page } = visit;
  await withDesign(visit.context, { 'plans.layout': 'switch' });
  await page.goto(shopUrl);
  await plans(page);
  check((await lengths(page)).join() === '1 month,12 months', 'The switch offers the lengths that every product is sold for, and no other');
  check((await shownLength(page)) === '12 months', 'It starts at the length that the products feature');
  check((await page.locator('.term').count()) === 2 && (await page.locator('.product').count()) === 0, 'Each product has one card');
  check((await priceOf(page, 'Premium')) === '$33.60' && (await priceOf(page, 'Family')) === '$84.00', 'with its price for that length');
  check((await card(page, 'Premium').locator('.term__length').innerText()) === '12 months', 'and a card says its length itself');
  check((await page.locator('.term__badge').count()) === 2, 'A featured length has its mark on each card that features it');
  check((await text(page, '.plans__title')) === 'Choose your plan', "The page is under the shop's own title, as a list of products is");
  await look(visit, 'switch-plans');

  // another length: every card changes with it
  await chooseLength(page, '1 month');
  await card(page, 'Premium').locator('.term__length', { hasText: '1 month' }).waitFor();
  check(
    (await priceOf(page, 'Premium')) === '$5.00' && (await priceOf(page, 'Family')) === '$9.00',
    'Another length shows each product at that one',
  );
  check((await page.locator('.term__badge').count()) === 0, 'A length that no product features has no mark');
  await look(visit, 'switch-month');

  // a product's other lengths are on its own page, and the length that was chosen is still chosen on the way back
  await card(page, 'Premium').locator('.term__more').click();
  await page.waitForURL(/\/products\//);
  await plans(page);
  check((await text(page, '.plans__title')) === 'Premium', "Other lengths lead to the product's own page");
  check((await page.locator('.term').count()) === 3, 'with every length of it, also one that the switch does not have');
  await page.locator('.plans__back a').click();
  await page.locator('.plans__periods').waitFor();
  check((await shownLength(page)) === '1 month', 'The length that a visitor chose is still chosen when they come back');

  // the card's button buys that product at that length
  await card(page, 'Family').locator('a.term__action').click();
  await page.waitForURL(/\/checkout\//);
  await page.locator('.pay__button').waitFor();
  check(page.url().includes(termOf('Family', 1)), "A card's button leads to the checkout of its product at the chosen length");
  check((await text(page, '.summary__product')) === 'Family', 'which names the product');

  // in another currency the switch is made of the lengths that are sold in it
  await page.goto(shopUrl);
  await plans(page);
  await page.locator('.plans__currency .segmented__option', { hasText: 'EUR' }).locator('input').check();
  await page.locator('.term__price .price', { hasText: '€' }).first().waitFor();
  check((await lengths(page)).join() === '1 month,12 months', 'The switch stays where the other currency has the same lengths');
  await close(visit);

  // a promotion code of a link goes along from a card, to the checkout and to the product's own page
  {
    const other = await open();
    await withDesign(other.context, { 'plans.layout': 'switch' });
    await other.page.goto(`${shopUrl}/?promo=WELCOME`);
    await plans(other.page);
    const premium = card(other.page, 'Premium');
    check(
      (await premium.locator('a.term__action').getAttribute('href')).includes('promo=WELCOME'),
      'A code of a link goes along to the checkout',
    );
    check((await premium.locator('.term__more').getAttribute('href')).includes('promo=WELCOME'), "and to the product's own page");
    await close(other);
  }

  // products that share no two lengths have nothing to switch between: a few show as cards, a long list as lines
  {
    const other = await open();
    await withDesign(other.context, { 'plans.layout': 'switch' });
    mock.shop.products.push(more('e3', 'Travel', [[1, 4]]));
    await other.page.goto(shopUrl);
    await plans(other.page);
    check((await other.page.locator('.plans__periods').count()) === 0, 'Products that share one length alone have no switch');
    check((await other.page.locator('.product').count()) === 3, 'Three of them show as cards');
    mock.shop.products.push(
      more('e4', 'Router', [
        [12, 60],
        [24, 99],
      ]),
    );
    await other.page.goto(shopUrl);
    await other.page.locator('.row__action').first().waitFor();
    check((await other.page.locator('.row').count()) === 4, 'and four of them as lines');
    await close(other);
    restoreSample();
  }

  // a design that leaves the layout to the shop's size: cards for a few products, the switch for more
  {
    const other = await open();
    await withDesign(other.context, { 'plans.layout': 'auto' });
    await other.page.goto(shopUrl);
    await plans(other.page);
    check(
      (await other.page.locator('.plans__periods').count()) === 0,
      'A shop of two products shows cards where its design leaves it to its size',
    );
    check((await other.page.locator('.product').count()) === 2, 'each product with all its lengths');
    mock.shop.products.push(
      more('e3', 'Basic', [
        [1, 3],
        [12, 27],
      ]),
      more('e4', 'Team', [
        [1, 19],
        [12, 180],
      ]),
    );
    await other.page.goto(shopUrl);
    await other.page.locator('.plans__periods').waitFor();
    check((await other.page.locator('.term').count()) === 4, 'A shop of four products that share two lengths shows the switch');
    check((await shownLength(other.page)) === '12 months', 'at the length that most of them feature');
    await close(other);
    restoreSample();
  }

  // the switch at a desktop's width, dark, and in Persian, with what a longer length saves
  for (const variant of [
    { size: DESKTOP, scheme: 'dark', folder: 'design', name: 'switch-desktop-dark' },
    { size: PHONE, scheme: 'light', language: 'fa', folder: 'design', name: 'switch-phone-fa' },
  ]) {
    const { name, ...options } = variant;
    const other = await open(options);
    await withDesign(other.context, { 'plans.layout': 'switch', 'plans.saving': 'percent', 'theme.preset': 'soft' });
    await other.page.goto(shopUrl);
    await plans(other.page);
    await look(other, name);
    await close(other);
  }
}

/** A preview: the same files at an address that one page may frame, which says what it shows. Nothing reaches a service. */
async function previewInAFrame() {
  // The page that frames the preview, at an address of its own: a browser lets a page that it was only handed, with no
  // server behind it, call nothing on this machine. "/framed" tries to frame the shop itself.
  const port = Number(new URL(shopUrl).port);
  const designer = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      req.url === '/framed'
        ? `<!doctype html><title>Framed</title><iframe id="shop" src="${shopUrl}/"></iframe>`
        : '<!doctype html><title>Designer</title><body style="margin:0"><iframe id="shop" title="Shop" style="width:420px;height:780px;border:0"></iframe>',
    );
  });
  await new Promise((done, fail) => designer.once('error', fail).listen(port + 9, done));
  const parent = `http://localhost:${port + 9}`;
  const preview = await startStatic({ port: port + 7, preview: { parents: [parent] } });
  const context = await browser.newContext({ viewport: DESKTOP, colorScheme: 'light' });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  const log = [];
  const asked = new Set();
  page.on('console', (message) => {
    if (message.type() === 'error') log.push(`${message.text()} (${message.location().url})`);
  });
  page.on('pageerror', (error) => log.push(`uncaught: ${error.message}`));
  page.on('request', (request) => asked.add(new URL(request.url()).origin));
  try {
    await page.goto(`${parent}/designer`);
    const tell = (message) =>
      page.evaluate(
        ([to, data]) => document.querySelector('#shop').contentWindow.postMessage({ channel: 'shop-preview', ...data }, to),
        [preview.url, message],
      );

    // the preview says that it is there, with nothing in it; then it is told what to show
    const ready = page.evaluate(
      () =>
        new Promise((done, fail) => {
          addEventListener('message', (event) => done({ origin: event.origin, data: event.data }), { once: true });
          setTimeout(() => fail(new Error('The preview never said that it is there')), 10_000);
        }),
    );
    await page.evaluate((address) => (document.querySelector('#shop').src = address), `${preview.url}/`);
    const said = await ready;
    check(
      said.origin === preview.url && said.data.type === 'ready' && said.data.format === 1,
      `The preview says that it is there: ${JSON.stringify(said)}`,
    );

    const shop = await (await fetch(`${mock.url}/api/shops/${mock.shop.shopId}`)).json();
    await tell({ type: 'open', shop, sample: 'three', design: { format: 1, settings: { 'theme.preset': 'soft' } }, language: 'en' });
    const frame = page.frameLocator('#shop');
    await frame.locator('a.term__action').first().waitFor();
    check((await frame.locator('.brand__name').innerText()) === 'Falcon VPN', "The preview shows the shop's own name");
    check((await frame.locator('.product').count()) === 3, 'with the products of the sample that was named');
    check((await frame.locator('html').getAttribute('data-theme')) === 'soft', 'in the design that it was given');

    // another design, at once and with nothing loaded anew
    await tell({ type: 'design', design: { format: 1, settings: { 'plans.layout': 'rows', 'theme.mode': 'dark' } } });
    await frame.locator('.row__action').first().waitFor();
    check((await frame.locator('.row').count()) === 3, 'A new design shows at once: the plans as lines');
    check((await frame.locator('html').getAttribute('data-theme')) === null, 'and what the new design no longer names is gone');
    check((await frame.locator('html').getAttribute('data-mode')) === 'dark', 'A preview shows a shop that is always dark');

    // another catalogue, another language, another page
    await tell({ type: 'shop', shop, sample: 'twelve' });
    await frame.locator('.row').nth(11).waitFor();
    await tell({ type: 'language', language: 'fa' });
    await frame.locator('html[dir="rtl"]').waitFor();
    await tell({ type: 'language', language: 'en' });
    await frame.locator('html[dir="ltr"]').waitFor();
    await tell({ type: 'page', page: 'checkout' });
    await frame.locator('.pay__button').waitFor();
    check((await frame.locator('.summary__product').innerText()) === 'Basic', "The checkout of the shop's first product and length");

    // nobody signs in or pays at a preview: the page says so, and stays
    await frame.locator('.pay__button').click();
    await frame.locator('.app-notice').waitFor();
    check(
      (await frame.locator('.app-notice').innerText()).includes('This is a preview'),
      'A step that would leave the preview says that it is one',
    );
    check((await frame.locator('.pay__button').count()) === 1, 'and the page stays');

    // the products change under a checkout: it is the new catalogue's first product then, and no plan that is gone
    await tell({ type: 'shop', shop, sample: 'one' });
    await frame.locator('.summary__product', { hasText: 'Premium' }).waitFor();
    // two catalogues told at once show in the order that they were told, whichever is the slower to come
    await tell({ type: 'shop', shop, sample: 'twelve' });
    await tell({ type: 'shop', shop, sample: 'one' });
    await frame.locator('.summary__product', { hasText: 'Premium' }).waitFor();
    await page.waitForTimeout(600);
    check((await frame.locator('.summary__product').innerText()) === 'Premium', 'The catalogue that was told last is the one that stays');

    // a checkout that was walked to by hand follows the catalogue too
    await tell({ type: 'shop', shop, sample: 'three' });
    await tell({ type: 'page', page: 'plans' });
    await frame.locator('a.term__action, .row__action').first().waitFor();
    await frame.locator('.row', { hasText: 'Family' }).locator('.row__action').click();
    await frame.locator('a.term__action').first().click();
    await frame.locator('.summary__product', { hasText: 'Family' }).waitFor();
    await tell({ type: 'shop', shop, sample: 'one' });
    await frame.locator('.summary__product', { hasText: 'Premium' }).waitFor();

    // a link that leads out of the shop is not followed: the frame would be another site's, which may not stand there
    await frame.locator('.footer a[href^="https://"]').first().click();
    await frame.locator('.app-notice', { hasText: 'a link that leads out of the shop' }).waitFor();
    check(new URL(page.frames()[1].url()).origin === preview.url, 'The frame is still the shop');

    // the shop's own products, as the page that frames it handed them over
    await tell({ type: 'shop', shop });
    await tell({ type: 'page', page: 'plans' });
    await frame.locator('.row').first().waitFor();
    check((await frame.locator('.row').count()) === 2, "The shop's own products show where no sample is named");

    // nothing was asked of anybody but the preview's own files, and the page that frames it
    const others = [...asked].filter((origin) => origin !== preview.url && origin !== parent);
    check(others.length === 0, `A preview calls nobody: ${others.join(', ')}`);
    check(log.length === 0, `The browser's log has an error:\n${log.join('\n')}`);

    // a preview's address by itself, with nobody to say what it shows: there is no shop there
    const alone = await context.newPage();
    await alone.goto(preview.url);
    await alone.locator('.status__title').waitFor();
    await alone.close();

    // and the shop itself is framed by nobody
    const framed = await context.newPage();
    await framed.goto(`${parent}/framed`);
    await sleep(1000);
    const shown = await framed
      .frameLocator('#shop')
      .locator('.brand__name')
      .count()
      .catch(() => 0);
    check(shown === 0, 'The shop itself shows in no frame');
    await framed.close();
  } finally {
    await context.close();
    await preview.close();
    await new Promise((done) => designer.close(done));
    designer.closeAllConnections();
  }
}

async function securityPolicy() {
  const visit = await open();
  const { page } = visit;
  await page.goto(shopUrl);
  await plans(page);

  const policies = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .evaluateAll((metas) => metas.map((meta) => meta.content));
  check(policies.length === 2, 'The page has its two policies: the one it came with, and the one for this shop');
  for (const policy of policies) {
    check(policy.includes("script-src 'self'") && policy.includes("style-src 'self'"), "Scripts and styles come from the page's own files");
    check(!policy.includes('unsafe'), 'Nothing inline is allowed');
  }
  const apiOrigin = new URL(mock.url).origin;
  check(policies[1].includes(`connect-src 'self' ${apiOrigin};`), `The page may call the API and the sign-in only: ${policies[1]}`);
  check(policies[1].includes(`img-src 'self' ${apiOrigin} data:;`), 'Pictures come from the page itself and the API only');

  // what the browser refuses under these policies
  const refused = (attempt) =>
    page.evaluate(
      (code) =>
        new Promise((done) => {
          document.addEventListener('securitypolicyviolation', (event) => done(event.effectiveDirective), { once: true });
          if (code === 'call') fetch('https://example.com/elsewhere').catch(() => undefined);
          if (code === 'style')
            document.head.append(Object.assign(document.createElement('style'), { textContent: 'body { display: none }' }));
          if (code === 'script')
            document.head.append(Object.assign(document.createElement('script'), { textContent: 'window.__inline = true' }));
          if (code === 'picture')
            document.body.append(Object.assign(document.createElement('img'), { src: 'https://example.com/picture.png' }));
          setTimeout(() => done('nothing was refused'), 2000);
        }),
      attempt,
    );
  check((await refused('call')) === 'connect-src', 'A call to another site is refused');
  check((await refused('style')) === 'style-src-elem', 'An inline style is refused');
  check((await refused('script')) === 'script-src-elem', 'An inline script is refused');
  check((await refused('picture')) === 'img-src', 'A picture from another site is refused');
  check((await page.evaluate(() => window.__inline)) === undefined, 'The inline script did not run');
  check(await page.locator('body').isVisible(), 'The inline style was not applied');

  // the sign-in still works under it: its calls go to the sign-in service's own site
  await signIn(page);
  await close(visit, { expect: [/Content Security Policy/], elsewhere: [/^https:\/\/example\.com\//] });
}

/**
 * Records every frame that stands on the screen from now on, until the function it answers is called. Not the browser's
 * own empty page, which shows for a moment before it has read that the page has two looks: no page can colour that one.
 */
async function recordFrames(page) {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('meta[name="color-scheme"]')) return;
      window.__looksRead = performance.timeOrigin + performance.now();
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });

  const session = await page.context().newCDPSession(page);
  const frames = [];
  session.on('Page.screencastFrame', (frame) => {
    frames.push({ time: frame.metadata.timestamp * 1000, picture: Buffer.from(frame.data, 'base64') });
    // the browser sends the next frame only once this one is taken
    session.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  });
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  return async () => {
    await session.send('Page.stopScreencast');
    // a frame stands until the next one comes, and one that was on its way as the page was read comes a little later
    const start = (await page.evaluate(() => window.__looksRead ?? performance.timeOrigin)) + 50;
    return frames.filter((_, index) => index === frames.length - 1 || frames[index + 1].time > start).map((frame) => frame.picture);
  };
}

async function rightLookFromTheFirstFrame() {
  for (const scheme of ['dark', 'light']) {
    for (const path of ['/', `/checkout/${termOf('Premium', 12)}`]) {
      const context = await browser.newContext({ viewport: PHONE, colorScheme: scheme });
      await leadToTheMock(context);
      const page = await context.newPage();
      // The style sheet and the scripts come late, as on a slow line: the page's start stands long enough to be seen.
      await page.route(/\.css($|\?)/, async (route) => {
        await sleep(400);
        await route.continue();
      });
      await page.route(/\.js($|\?)/, async (route) => {
        await sleep(1000);
        await route.continue();
      });

      const stop = await recordFrames(page);
      await page.goto(shopUrl + path);
      await page.locator('.pay__button, a.term__action').first().waitFor();
      await sleep(200);
      const shares = (await stop()).map(brightShare);
      await context.close();

      check(shares.length >= 5, `Only ${shares.length} frames of ${path} were painted`);
      const wrong = scheme === 'dark' ? shares.findIndex((share) => share > 0.25) : shares.findIndex((share) => share < 0.5);
      check(
        wrong < 0,
        `In a ${scheme} system, frame ${wrong + 1} of ${shares.length} at ${path} is ${(shares[wrong] * 100).toFixed(0)}% bright: ` +
          (scheme === 'dark' ? 'a bright frame before the dark page' : 'a dark frame before the light page'),
      );
    }
  }

  // A shop that keeps to one look, in a system of the other, as a host serves it with its design in the page: the page
  // itself says the look before a style has come. The browser draws no frame while a page's styles are on their way, so
  // it is asked instead which look it has taken by then: the colour of its own text on its own ground says it.
  for (const [mode, scheme] of [
    ['dark', 'light'],
    ['light', 'dark'],
  ]) {
    const carrying = await startStatic({
      port: Number(new URL(shopUrl).port) + 8,
      design: { format: 1, settings: { 'theme.mode': mode, 'footer.note': { text: "a text with $' and $& in it" } } },
    });
    try {
      const context = await browser.newContext({ viewport: PHONE, colorScheme: scheme });
      await leadToTheMock(context);
      const page = await context.newPage();
      let stylesCame = false;
      await page.route(/\.css($|\?)/, async (route) => {
        await sleep(1500);
        stylesCame = true;
        await route.continue();
      });

      await page.goto(carrying.url, { waitUntil: 'commit' });
      await page.waitForFunction(() => document.querySelector('meta[name="color-scheme"]') !== null && document.body !== null, null, {
        polling: 50,
      });
      const ink = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'CanvasText';
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      check(!stylesCame, 'The page was asked before its styles came');
      check(
        ink === (mode === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)'),
        `A shop that is always ${mode}, in a ${scheme} system, has the browser's text as ${ink} before its styles have come`,
      );

      await page.locator('a.term__action').first().waitFor();
      const written = await page.evaluate(() => ({
        mode: document.documentElement.getAttribute('data-mode'),
        scheme: document.querySelector('meta[name="color-scheme"]')?.getAttribute('content'),
        blocks: document.querySelectorAll('#shop-design').length,
        note: JSON.parse(document.getElementById('shop-design')?.textContent ?? '{}').settings?.['footer.note']?.text,
      }));
      await context.close();
      check(written.mode === mode && written.scheme === mode, `The served page says its look itself: ${JSON.stringify(written)}`);
      check(
        written.blocks === 1 && written.note === "a text with $' and $& in it",
        `A design's text is in the page as it was written, and ends no block early: ${JSON.stringify(written)}`,
      );
    } finally {
      await carrying.close();
    }
  }
}

/** Every page, as one kind of visitor sees it: a picture of each. */
async function pictures(variant) {
  mock.set('autoRenew', 'choice');
  if (variant.language === 'fa') translateSample();
  const visit = await open(variant);
  const { page } = visit;
  const shot = (name) => look(visit, name);

  await page.goto(shopUrl);
  await plans(page);
  await shot('01-plans');

  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 3)}?promo=WELCOME`);
  await page.locator('.notice--success').waitFor();
  await shot('02-checkout');

  await payButton(page).click();
  await page.waitForURL(/\/id\/authorize/);
  await shot('03-mock-sign-in');
  await continueAsSara(page);
  await page.locator('.pay__who').waitFor();
  await page.locator('.notice--success').waitFor();
  await shot('04-checkout-signed-in');

  await toPaymentPage(page);
  await shot('05-mock-payment-page');
  await atPaymentPage(page, 'cancel');
  await page.locator('.order__actions .button').waitFor();
  await shot('06-order-waiting');

  mock.set('delivery', 3_600_000);
  await page.locator('.order__actions .button').click();
  await atPaymentPage(page, 'once');
  await page.locator('.order__head .spinner').waitFor();
  await page.locator('.order__actions').waitFor({ state: 'detached' });
  await shot('07-order-processing');
  mock.set('delivery', 0);
  await page.locator('.code').waitFor();
  await shot('08-order-code');

  // a code that renews by itself: what is said of it before, and how it is shown after
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 12)}`);
  await page.locator('.pay__who').waitFor();
  await shot('08-checkout-renewing');
  await toPaymentPage(page);
  await atPaymentPage(page, 'recurring');
  await page.locator('.renewal').waitFor();
  await shot('08-order-renewing');

  // two more orders, so My codes has one of each kind
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 1)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.locator('.order__actions .button').waitFor();
  mock.act('cancel-unpaid');
  await page.locator('.order__head .status__icon--neutral').waitFor();
  await shot('09-order-canceled');

  await page.goto(`${shopUrl}/checkout/${termOf('Family', 12)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.goto(`${shopUrl}/orders`);
  await page.locator('a.order-row').first().waitFor();
  await shot('10-my-codes');

  await page.locator('.menu__trigger', { has: page.locator('.avatar') }).click();
  await page.locator('button.menu__item').waitFor();
  await shot('11-account-menu');
  await page.locator('button.menu__item').click();
  await page.waitForURL(/\/auth\/signed-out/);
  await page.locator('.status__title').waitFor();
  await shot('12-signed-out');

  await page.locator('.language-menu .menu__trigger').click();
  await page.locator('.menu__panel').waitFor();
  await shot('13-language-menu');
  await page.keyboard.press('Escape');

  await page.goto(`${shopUrl}/no/such/page`);
  await page.locator('.status__title').waitFor();
  await shot('14-not-found');

  mock.set('shop', 'closed');
  await page.goto(shopUrl);
  await page.locator('.status__title').waitFor();
  await shot('15-shop-not-open');
  mock.set('shop', 'open');

  mock.set('service', 'down');
  await page.goto(shopUrl);
  await page.locator('.status__title').waitFor();
  await shot('16-shop-not-answering');
  mock.set('service', 'up');

  // a customer without orders
  mock.act('reset');
  await page.goto(`${shopUrl}/orders`);
  await continueAsSara(page);
  await page.locator('.status__title').waitFor();
  await shot('17-my-codes-empty');

  // support: nothing yet, a question with a file, sent, answered, its picture, the list
  await page.goto(`${shopUrl}/support`);
  await page.locator('.status .button--primary').waitFor();
  await shot('17-support-empty');
  await page.goto(`${shopUrl}/checkout/${termOf('Premium', 3)}`);
  await page.locator('.pay__who').waitFor();
  await toPaymentPage(page);
  await atPaymentPage(page, 'cancel');
  await page.locator('.order__back a').nth(1).click();
  await messageBox(page).fill(
    variant.language === 'fa'
      ? 'کد من 1234 5678 9012 3456 7890 دیگر کار نمی‌کند.\nبرنامه می‌گوید زمانش تمام شده است.'
      : 'My code 1234 5678 9012 3456 7890 stopped.\nThe app says that it has ended.',
  );
  await page.locator('#message-files').setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await page.locator('shop-composer .files__item').waitFor();
  await page.locator('#about-order').waitFor();
  await shot('17-new-ticket');
  await sendButton(page).click();
  await page.waitForURL(onTicket);
  await page.locator('.chat__message').waitFor();
  await shot('17-ticket-sent');
  mock.act('answer-tickets');
  await page.reload();
  await page.locator('.chat__message').nth(1).waitFor();
  await shot('17-ticket-answered');
  await page.locator('.files__open').click();
  await pictureLoads(page.locator('.viewer__picture'));
  await shot('17-ticket-picture');
  await page.keyboard.press('Escape');
  for (const words of ['How do I pay with another card?', 'Does it work on my TV?']) {
    await page.goto(`${shopUrl}/support/new`);
    await messageBox(page).fill(words);
    await sendButton(page).click();
    await page.waitForURL(onTicket);
    // the page has read the ticket: an answer that it still finds in there is read at once, and nothing is new then
    await page.locator('.chat__message').waitFor();
    if (words.startsWith('How')) mock.act('answer-tickets');
  }
  await page.goto(`${shopUrl}/support`);
  await page.locator('a.order-row').nth(2).waitFor();
  await page.locator('.menu__trigger', { has: page.locator('.avatar') }).click();
  await page.locator('.menu__pill').waitFor();
  await shot('17-support-list');
  await page.keyboard.press('Escape');

  // one product: the common case
  mock.shop.products = mock.shop.products.slice(0, 1);
  await page.goto(shopUrl);
  await plans(page);
  await shot('18-plans-one-product');

  await close(visit, { expect: [refusal(404), refusal(503)] });
}

// --- the run ---------------------------------------------------------------------------------------------------------------

let shop;
try {
  // the steps on renewals turn on themselves that a code can renew
  mock = await startMock({ port: mockPort, log: false, switches: { autoRenew: 'off' } });
  if (overDevServer) shopUrl = 'http://localhost:4310';
  else {
    const newer = newerThanTheBuild();
    if (newer) throw new Error(`The build is older than ${newer}: run "npm run build" first.`);
    shop = await startStatic(option('--port') ? { port: Number(option('--port')) } : undefined);
    shopUrl = shop.url;
  }
  keepSample();
  browser = await chromium.launch();
  console.log(`The shop is on ${shopUrl}, the mock on ${mock.url}${withPictures ? `, the pictures go to ${out}` : ''}\n`);

  await step('the plans, the code WELCOME, sign in, pay, the code shown, My codes, sign out', happyPath);
  await step(
    'a code that renews by itself: what is said before, the choice on the payment page, its next payment, canceled and begun again',
    renewsByItself,
  );
  await step(
    'a code that was paid once: its next term is due in its last days, the same code runs on, an unpaid renewal waits with it',
    renewedByHand,
  );
  await step("codes of others: one that an app store charges for, and one that the shop can't show any more", codesOfOthers);
  await step("promotion codes: every outcome in the page's own words", promotionCodes);
  await step('a refused price: said beside the button, and the button works again', refusedPrice);
  await step("refused orders: the shop can't deliver, the plan is not sold; a double click orders once", refusedOrders);
  await step('canceled orders: nothing was charged, or the money goes back; Pay now', canceledOrders);
  await step('a long wait: the order page gives up after 3 minutes, with a way to look again', longWait);
  await step('a shop that is not there, a service that does not answer: one message, Try again', shopNotThere);
  await step("a slow answer: the page's own shapes, and nothing moves", slowAnswer);
  await step('sign-in: back to the page, a quiet renewal, a 401 leads to sign in again', signInAgain);
  await step('sign-in canceled: said so, and later back to where they were going', signInCanceled);
  await step('sign-in refused: an email address that is not verified, a used answer', signInRefused);
  await step('sign-in started by the sign-in service, as after a link in a mail', signInStartedByTheService);
  await step('addresses that lead nowhere: a page, a plan, an order', addressesThatLeadNowhere);
  await step('the currency switch and the language menu; Persian right to left', currencyAndLanguage);
  await step("the shop's own icon: in the bar and on the tab, another one where the system is dark", shopsIcon);
  await step("the shop's app: a card for each device, the visitor's own first; a command copied; an app elsewhere, or none", appsPage);
  await step('support: a question with files, its number, the answer and its sign, closed and written on again', supportPages);
  await step('another brand: a pale colour, a broken icon, one product, one currency', anotherBrand);
  await step(
    "a shop's design: another look, a shop that keeps to light or to dark, a design that can't be read, one in the page itself",
    designedLooks,
  );
  await step(
    "a design's details: corners and a font apart from the look, the words on the featured plan, the shop's first language, the code's box behind a link",
    designedDetails,
  );
  await step("a design's accent colour, readable whatever it is; a header without the shop's name", accentAndHeader);
  await step('prices as a design has them: the price a month first, what a longer length saves, the same as lines', designedPrices);
  await step('a promotion code in a link: said on the plans, applied at the checkout, kept on the way back', codeInALink);
  await step("the plans as lines: a product's own page, one length straight to the checkout, a product that is gone", plansAsRows);
  await step(
    'the plans under a switch of lengths: each product at the chosen one, a choice that is kept, cards or lines where there is nothing to switch',
    plansUnderASwitch,
  );
  if (!overDevServer)
    await step('a preview: framed by the one page that may, shown what that page says, and calling nobody', previewInAFrame);
  await step("the security policy: only the page's own files, the API and the sign-in", securityPolicy);
  if (!overDevServer) await step('dark in a dark system and light in a light one, from the first frame', rightLookFromTheFirstFrame);

  if (withPictures) {
    for (const language of ['en', 'fa']) {
      for (const [width, size] of [
        ['phone', PHONE],
        ['desktop', DESKTOP],
      ]) {
        for (const scheme of ['light', 'dark']) {
          const folder = `${width}-${scheme}-${language}`;
          await step(`pictures: ${folder}`, () => pictures({ size, scheme, language, folder }));
        }
      }
    }
  }
} catch (error) {
  // the walk could not begin: no build, no browser, or a port that is taken
  failures.push('the start');
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${error.port} is in use. Stop "npm start" and "npm run mock" first, or name other ports with --port and --mock-port; or keep "npm start" and run the walk with --dev.`
      : error.message,
  );
} finally {
  await browser?.close();
  await shop?.close();
  await mock?.close();
}

console.log(failures.length === 0 ? '\nThe walk passed.' : `\n${failures.length} of the walk's steps failed:\n  ${failures.join('\n  ')}`);
process.exit(failures.length === 0 ? 0 : 1);
