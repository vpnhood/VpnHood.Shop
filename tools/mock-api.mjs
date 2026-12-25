#!/usr/bin/env node
/**
 * A mock of the customer API (docs/customer-api.md), for development, demos and the browser walk.
 * Plain Node, nothing to install. Everything is kept in memory and is gone when it stops.
 *
 *   node tools/mock-api.mjs        the API on http://localhost:4311, its switches on http://localhost:4311/mock
 *
 * Beside the API it plays the two services a real shop has around it:
 *   /id    a sign-in service (OpenID Connect, authorization code with PKCE) with one customer, Sara
 *   /pay   a payment page with "Recurring Payment" and "One-Time Payment", or "Pay" alone, and "Cancel"
 *
 * The switches for the unhappy paths are set on the /mock page, by MOCK_<NAME> in the environment
 * (MOCK_DELAY=1500, MOCK_SHOP=closed), or in code through what startMock() returns.
 */
import { createHash, createSign, createVerify, generateKeyPairSync, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { TICKET_BODY_SIZE, createTickets } from './mock-tickets.mjs';

export const DEFAULT_PORT = 4311;
/** The sample shop's id: the one public/shop.config.json names. */
export const SHOP_ID = '0190f5a2-7c1e-7a3b-9d4e-2f6b8c1a5e70';

const CLIENT_ID = 'shop';
const SHOP_SCOPE = 'shop';

/** Every switch, its usual value first. A number is in milliseconds, tokenLife in seconds. */
export const SWITCHES = [
  { name: 'shop', values: ['open', 'closed'], about: 'closed: the shop is not there (404 shop-not-found)' },
  { name: 'service', values: ['up', 'down'], about: 'down: every API address answers 503' },
  { name: 'delay', usual: 0, about: 'every API answer waits this long (ms)' },
  {
    name: 'promotion',
    values: ['on', 'off'],
    about: 'off: the Launch promotion has ended, so a price shown before it is refused (409 order-price-changed)',
  },
  {
    name: 'autoRenew',
    values: ['choice', 'no-methods', 'off'],
    about:
      "whether a code can renew by itself. choice: whoever pays chooses on the payment page; no-methods: the same, but the page can keep no payment method, as a shop's that takes crypto alone, and has one button; off: no product of the shop can",
  },
  {
    name: 'order',
    values: ['ok', 'not-offered', 'not-available'],
    about: 'what a new order answers (409 order-not-offered, 503 order-not-available)',
  },
  { name: 'payment', values: ['ok', 'cancel'], about: 'cancel: a paid order is canceled, as when no code could be made' },
  { name: 'confirm', usual: 0, about: 'how long a paid order still says AwaitingPayment (ms)' },
  { name: 'delivery', usual: 2000, about: 'how long a paid order is Processing (ms)' },
  {
    name: 'expiry',
    values: ['first-use', 'dated'],
    about: 'dated: the time of a code that can never renew by itself starts at its delivery, so it has an end date, as one that can has',
  },
  {
    name: 'renewal',
    values: ['ok', 'charging', 'refused'],
    about: "how a code's next payment stands. charging: its bank has it; refused: the payment method was refused, and is tried again",
  },
  {
    name: 'code',
    values: ['enabled', 'disabled', 'gone'],
    about: "disabled: a code is answered with isEnabled false; gone: the shop can't show or renew it any more (409 order-no-code)",
  },
  {
    name: 'store',
    values: ['none', 'GooglePlay', 'AppStore'],
    about: "the app store that every order was bought at, in the shop's own app: it charges for it, and renews it",
  },
  {
    name: 'signIn',
    values: ['ok', 'invalid', 'email-not-verified'],
    about: 'what customer/sign-in answers (400 sign-in-invalid, 403 email-not-verified)',
  },
  {
    name: 'icon',
    values: ['none', 'one', 'two'],
    about: "the shop's own icon. one: the same on every page; two: another one on a dark page",
  },
  {
    name: 'app',
    values: ['every', 'android', 'link', 'none'],
    about:
      "the shop's app. every: a download for each device; android: a file for Android alone; link: only a page elsewhere; none: nothing",
  },
  {
    name: 'tickets',
    values: ['on', 'off', 'too-many', 'away'],
    about:
      "the shop's support here. off: the shop helps at its support address alone; too-many: a new ticket is refused (409 ticket-too-many-open); away: 503 ticket-unavailable",
  },
  { name: 'tokenLife', usual: 3600, about: 'how long an access token lasts (s)' },
];

/** What can be done to the mock's state at once. */
export const ACTIONS = [
  { name: 'expire-tokens', about: 'every access token given so far stops working (401); the page renews it quietly' },
  { name: 'end-sign-ins', about: 'access and refresh tokens stop working: the customer has to sign in again' },
  { name: 'cancel-unpaid', about: 'every order that waits for its payment is canceled, as when it was not paid in time' },
  { name: 'near-codes', about: 'every code ends in three days: the next term of one that does not renew by itself is due' },
  { name: 'end-codes', about: 'the time of every code ended three days ago, and so did every renewal' },
  { name: 'forget-customers', about: 'the shop does not know who signed in any more (404 customer-not-found); the page tells it again' },
  { name: 'answer-tickets', about: 'the shop answers every ticket that waits' },
  { name: 'close-tickets', about: 'every ticket is closed' },
  { name: 'reset', about: 'forget the orders, the tickets, the customers and the sign-ins, and set every switch back' },
];

/** The promotion codes to try at the checkout, one for each outcome. */
function sampleCodes() {
  return {
    WELCOME: { promotionId: '01a28bb9-e2c4-7d10-8b6f-5a7c9e1f3b02', label: 'Welcome: 10% off', labelTranslations: {}, off: 0.1 },
    FAMILY10: {
      promotionId: '01a28bb9-e2c4-7d10-8b6f-5a7c9e1f3b03',
      label: 'Family: 10% off',
      labelTranslations: {},
      off: 0.1,
      product: 'Family',
    },
    // a lower price than the shop's own offer gives
    DEEP: { promotionId: '01a28bb9-e2c4-7d10-8b6f-5a7c9e1f3b05', label: 'Deep: 30% off', labelTranslations: {}, off: 0.3 },
    // months more at the term's own price
    LONGER: {
      promotionId: '01a28bb9-e2c4-7d10-8b6f-5a7c9e1f3b04',
      label: 'Longer: 3 months free',
      labelTranslations: {},
      off: 0,
      months: 3,
    },
    SOON: { outcome: 'NotStarted' },
    ENDED: { outcome: 'Ended' },
    USEDUP: { outcome: 'UsedUp' },
    VIP: { outcome: 'NotForThisBuyer' },
  };
}

function sampleShop(issuer) {
  return {
    shopId: SHOP_ID,
    name: 'Falcon VPN',
    color: '#594ae2',
    iconUrl: null,
    darkIconUrl: null,
    currencies: ['USD', 'EUR'],
    signIn: { issuer, clientId: CLIENT_ID, scope: SHOP_SCOPE },
    termsOfUseUrl: 'https://example.com/terms',
    privacyPolicyUrl: 'https://example.com/privacy',
    supportUrl: 'https://example.com/support',
    appUrl: 'https://example.com/app',
    app: sampleApp(),
    /** The promotion everyone gets: it lowers the first term of a code in the lengths it names, once for each code. */
    launch: {
      promotionId: '01a28bb9-e2c4-7d10-8b6f-5a7c9e1f3b01',
      label: 'Launch: 20% off',
      labelTranslations: {},
      off: 0.2,
      termIds: ['01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d13'],
    },
    products: [
      {
        productId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d10',
        name: 'Premium',
        nameTranslations: { fa: 'ویژه' },
        description: 'Every server, on up to 5 devices.',
        descriptionTranslations: {},
        terms: [
          { termId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d11', months: 1, isFeatured: false, list: { USD: 5, EUR: 4.6 } },
          { termId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d12', months: 3, isFeatured: false, list: { USD: 13.5, EUR: 12.3 } },
          { termId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d13', months: 12, isFeatured: true, list: { USD: 42, EUR: 38.4 } },
        ],
      },
      {
        productId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d20',
        name: 'Family',
        nameTranslations: {},
        description: 'Every server, on up to 10 devices.',
        descriptionTranslations: {},
        terms: [
          { termId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d21', months: 1, isFeatured: false, list: { USD: 9, EUR: 8.2 } },
          { termId: '01a28bb9-d0a1-7c11-9a01-3f5b8e2c4d22', months: 12, isFeatured: true, list: { USD: 84, EUR: 76.8 } },
        ],
      },
    ],
  };
}

/** The shop's own app, with one download of every kind. */
function sampleApp() {
  const files = 'https://files.example.com/6f1c0d5e8a3b4c7d9e2f1a0b5c8d7e6f';
  const store = (kind, url, minOsVersion) => ({ kind, url, version: null, size: null, minOsVersion });
  const file = (kind, name, size, minOsVersion) => ({ kind, url: `${files}/1.0.3/${name}`, version: '1.0.3', size, minOsVersion });
  return {
    name: 'Falcon VPN',
    downloads: [
      store('GooglePlay', 'https://play.google.com/store/apps/details?id=com.example.falconvpn', '7.0'),
      store('GalaxyStore', 'https://galaxystore.samsung.com/detail/com.example.falconvpn', '7.0'),
      file('AndroidFile', 'FalconVPN.apk', 146_800_640, '7.0'),
      store('AppStore', 'https://apps.apple.com/app/id1234567890', '18.0'),
      store('AppleTv', 'https://apps.apple.com/app/id1234567890', '17.0'),
      file('WindowsFile', 'FalconVPN-win-x64.exe', 71_303_168, '10'),
      file('LinuxFile', 'FalconVPN-linux.run', 88_080_384, null),
      file('RouterArm64File', 'FalconVPN-openwrt-aarch64.apk', 48_234_496, '25.12'),
      file('RouterX64File', 'FalconVPN-openwrt-x86_64.apk', 50_331_648, '25.12'),
    ],
  };
}

const SARA = { sub: 'sara', email: 'sara@example.com', name: 'Sara' };

/** A falcon's wing as a seller might upload it: one colour for light pages, another for dark ones. */
const sampleIcon = (color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M6 14c18-4 38 0 52 20-10-4-18-4-25-1 7 3 12 8 14 16-8-7-17-9-26-7 4 2 7 5 8 10C18 48 8 34 6 14z" fill="${color}"/></svg>`;

const money = (amount) => Math.round(amount * 100) / 100;
const seconds = () => Math.floor(Date.now() / 1000);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const base64Url = (input) => Buffer.from(input).toString('base64url');
const isGuid = (text) => typeof text === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text);
const isWebAddress = (text) => {
  try {
    return ['http:', 'https:'].includes(new URL(text).protocol);
  } catch {
    return false;
  }
};

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Starts the mock.
 * @param {{ port?: number, publicUrl?: string, switches?: Record<string, string | number>, log?: false | ((line: string) => void) }} [options]
 */
export async function startMock(options = {}) {
  const port = options.port ?? DEFAULT_PORT;
  const publicUrl = (options.publicUrl ?? `http://localhost:${port}`).replace(/\/+$/, '');
  const issuer = `${publicUrl}/id`;
  const log = options.log === false ? () => {} : (options.log ?? ((line) => console.log(line)));

  const usual = Object.fromEntries(SWITCHES.map((s) => [s.name, s.values ? s.values[0] : s.usual]));
  const switches = { ...usual };
  const first = { ...usual };

  /** Sets a switch; throws for a name or a value it does not have. */
  function set(name, value) {
    const known = SWITCHES.find((s) => s.name.toLowerCase() === String(name).toLowerCase());
    if (!known) throw new Error(`No switch "${name}". There are: ${SWITCHES.map((s) => s.name).join(', ')}`);
    if (known.values) {
      if (!known.values.includes(String(value))) throw new Error(`"${known.name}" is one of: ${known.values.join(', ')}`);
      switches[known.name] = String(value);
    } else {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0) throw new Error(`"${known.name}" is a number, 0 or more`);
      switches[known.name] = number;
    }
  }

  for (const [name, value] of Object.entries(options.switches ?? {})) set(name, value);
  Object.assign(first, switches);

  const shop = sampleShop(issuer);
  const codes = sampleCodes();
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyId = randomBytes(8).toString('hex');
  const tickets = createTickets();

  /** What a reset forgets. */
  const memory = {
    customers: new Map(), // sub → customer
    forgotten: new Map(), // sub → a customer the shop has to be told about again
    orders: [], // the newest first
    invoices: [], // the invoices and credit notes that the mock payment service made, the newest first
    requests: new Map(), // requestId → { fingerprint, order }
    grants: new Map(), // authorization code → what it was given for
    refreshTokens: new Map(), // refresh token → its sign-in
    tokenGeneration: 1,
  };

  // --- tokens ----------------------------------------------------------------------------------------------------

  function signJwt(claims) {
    const head = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: keyId }));
    const body = base64Url(JSON.stringify(claims));
    const signature = createSign('RSA-SHA256').update(`${head}.${body}`).sign(keys.privateKey).toString('base64url');
    return `${head}.${body}.${signature}`;
  }

  /** The claims of a token this mock signed and that has not run out; null for any other. */
  function readJwt(token) {
    try {
      const [head, body, signature] = String(token).split('.');
      const good = createVerify('RSA-SHA256').update(`${head}.${body}`).verify(keys.publicKey, signature, 'base64url');
      if (!good) return null;
      const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return claims.iss === issuer && claims.exp > seconds() ? claims : null;
    } catch {
      return null;
    }
  }

  function tokensFor(signIn, withIdToken) {
    const now = seconds();
    const answer = {
      access_token: signJwt({
        iss: issuer,
        sub: signIn.sub,
        aud: 'shop-api',
        client_id: signIn.clientId,
        scope: signIn.scope,
        iat: now,
        exp: now + switches.tokenLife,
        gen: memory.tokenGeneration,
      }),
      token_type: 'Bearer',
      expires_in: switches.tokenLife,
      scope: signIn.scope,
    };
    if (withIdToken) {
      answer.id_token = signJwt({
        iss: issuer,
        sub: signIn.sub,
        aud: signIn.clientId,
        iat: now,
        exp: now + 300,
        auth_time: signIn.time,
        nonce: signIn.nonce,
        email: SARA.email,
        email_verified: switches.signIn !== 'email-not-verified',
        ...(signIn.scope.split(' ').includes('profile') ? { name: SARA.name } : {}),
      });
    }
    if (signIn.scope.split(' ').includes('offline_access')) {
      signIn.refreshToken ??= randomBytes(32).toString('base64url');
      memory.refreshTokens.set(signIn.refreshToken, signIn);
      answer.refresh_token = signIn.refreshToken;
    }
    return answer;
  }

  /** The customer a request's access token names; undefined without a token that still works. */
  function bearer(req) {
    const match = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '');
    const claims = match ? readJwt(match[1]) : null;
    return claims && claims.aud === 'shop-api' && claims.gen === memory.tokenGeneration ? claims.sub : undefined;
  }

  // --- prices ----------------------------------------------------------------------------------------------------

  /** Whether the shop's codes can renew by themselves: whoever pays then chooses. */
  const canAutoRenew = () => switches.autoRenew !== 'off';

  function findTerm(termId) {
    for (const product of shop.products) {
      const term = product.terms.find((t) => t.termId === termId);
      if (term) return { product, term };
    }
    return null;
  }

  /**
   * What a term costs now in a currency, with a promotion code or without; null where it has no price. `root` is the order whose code is
   * to run on: a promotion is for a code's first term, so one that the code had is over for it.
   */
  function priceOf(product, term, currency, code, root = null) {
    const listPrice = term.list[currency];
    if (listPrice === undefined) return null;

    const had = root ? memory.orders.filter((o) => o.paidAt !== null && rootOf(o) === root).map((o) => o.promotionId) : [];
    let price = listPrice;
    let extraMonths = 0;
    let promotion = null;
    let priorPrice = null;
    if (switches.promotion === 'on' && shop.launch.termIds.includes(term.termId) && !had.includes(shop.launch.promotionId)) {
      price = money(listPrice * (1 - shop.launch.off));
      extraMonths = shop.launch.months ?? 0;
      promotion = shop.launch;
      // the lowest price of the 30 days before the reduction: here the list price
      priorPrice = listPrice;
    }
    // what the buyer gets without a code, which an applied one is held against
    const other = { price, months: term.months + extraMonths };

    let codeOutcome = null;
    const typed = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (typed) {
      const found = codes[typed];
      if (!found) codeOutcome = 'Unknown';
      else if (found.outcome) codeOutcome = found.outcome;
      else if (found.product && found.product !== product.name) codeOutcome = 'NotForThisPurchase';
      else if (had.includes(found.promotionId)) codeOutcome = 'UsedUp';
      // the lowest price wins, then the most months
      else if (money(listPrice * (1 - found.off)) > price) codeOutcome = 'NotBetter';
      else if (money(listPrice * (1 - found.off)) === price && (found.months ?? 0) <= extraMonths) codeOutcome = 'NotBetter';
      else {
        codeOutcome = 'Applied';
        price = money(listPrice * (1 - found.off));
        extraMonths = found.months ?? 0;
        promotion = found;
        // a code is one buyer's reduction, not one announced to everyone
        priorPrice = null;
      }
    }

    // every payment of a code that renews by itself: an offer is for the first
    const steps =
      canAutoRenew() && price !== listPrice
        ? [
            { price, termCount: 1 },
            { price: listPrice, termCount: null },
          ]
        : [{ price, termCount: canAutoRenew() ? null : 1 }];

    const months = term.months + extraMonths;
    return {
      currency,
      listPrice,
      price,
      months,
      monthlyPrice: money(price / months),
      canAutoRenew: canAutoRenew(),
      steps,
      promotionId: promotion?.promotionId ?? null,
      promotionLabel: promotion?.label ?? null,
      promotionLabelTranslations: promotion?.labelTranslations ?? {},
      codeOutcome,
      codeSaving: codeOutcome === 'Applied' ? money(other.price - price) : null,
      codeMonths: codeOutcome === 'Applied' ? months - other.months : null,
      priorPrice,
    };
  }

  /** Why a code is not renewed with a term now; null where it is. */
  function refusalOfRenewal(code, { product, term }) {
    if (product.productId !== code.productId) return 'order-not-offered';
    if (code.status !== 'Delivered' || switches.code === 'gone') return 'order-no-code';
    if (switches.code === 'disabled') return 'order-code-off';
    if (!code.expirationTime) return 'order-code-not-started';
    if (code.subscription?.status === 'Active' && switches.renewal !== 'refused') return 'order-renews-already';
    return Date.parse(code.expirationTime) > addMonths(new Date(), term.months).getTime() + 60_000 ? 'order-paid-ahead' : null;
  }

  /** The shop's app as the switch has it: null for a shop that has none of its own. */
  function appAnswer(app) {
    if (switches.app === 'every') return app;
    return switches.app === 'android' ? { ...app, downloads: app.downloads.filter((download) => download.kind === 'AndroidFile') } : null;
  }

  function shopAnswer() {
    const { launch: _launch, products, app, ...rest } = shop;
    const icons = `${publicUrl}/api/shops/${shop.shopId}/icons`;
    return {
      ...rest,
      hasTickets: switches.tickets !== 'off',
      hasTicketMails: switches.tickets !== 'off',
      iconUrl: switches.icon === 'none' ? rest.iconUrl : `${icons}/light`,
      darkIconUrl: switches.icon === 'two' ? `${icons}/dark` : rest.darkIconUrl,
      appUrl: switches.app === 'none' ? null : rest.appUrl,
      app: appAnswer(app),
      products: products.map((product) => ({
        productId: product.productId,
        name: product.name,
        nameTranslations: product.nameTranslations,
        description: product.description,
        descriptionTranslations: product.descriptionTranslations,
        canAutoRenew: canAutoRenew(),
        terms: product.terms.map((term) => ({
          termId: term.termId,
          months: term.months,
          isFeatured: term.isFeatured,
          prices: shop.currencies
            .map((currency) => priceOf(product, term, currency, null))
            .filter((price) => price !== null)
            .map((price) => ({
              currency: price.currency,
              listPrice: price.listPrice,
              price: price.price,
              months: price.months,
              monthlyPrice: price.monthlyPrice,
              steps: price.steps,
              promotionLabel: price.promotionLabel,
              promotionLabelTranslations: price.promotionLabelTranslations,
              priorPrice: price.priorPrice,
            })),
        })),
      })),
    };
  }

  // --- orders ----------------------------------------------------------------------------------------------------

  const addInvoice = (order, kind, number, amount) => {
    const url = `${publicUrl}/pay/invoices/${number}`;
    memory.invoices.unshift({
      customerId: order.customerId,
      shown: { kind, number, issuedTime: new Date().toISOString(), amount, currency: order.currency, periodStartTime: null, url },
    });
    return { number, url };
  };

  /**
   * An order's invoice, which the payment service makes as it is paid, numbered as a new shop's are: the next number of its one
   * series. An order that cost nothing has none.
   */
  const issueInvoice = (order) => {
    if (order.invoice || order.price === 0) return;
    const count = memory.invoices.filter((x) => x.shown.kind === 'Invoice').length;
    order.invoice = addInvoice(order, 'Invoice', String(count + 1), order.price);
  };

  /** Moves a paid order on as time passes: AwaitingPayment, then Processing, then Delivered or Canceled. */
  function settle(order) {
    if (order.paidAt === null || order.status === 'Delivered' || order.status === 'Canceled') return order;
    const processingAt = order.paidAt + switches.confirm;
    if (Date.now() < processingAt) return order;
    order.status = 'Processing';
    order.paymentUrl = null;
    issueInvoice(order);
    if (Date.now() < processingAt + switches.delivery) return order;
    if (switches.payment === 'cancel') {
      // its money went back
      order.status = 'Canceled';
      if (order.invoice) addInvoice(order, 'CreditNote', `${order.invoice.number}-CN-1`, -order.price);
      return order;
    }
    order.status = 'Delivered';
    if (order.renewedOrderId) renew(order);
    else {
      order.accessCode = Array.from({ length: 20 }, () => randomInt(10)).join('');
      if (order.canAutoRenew || switches.expiry === 'dated') order.expirationTime = addMonths(new Date(), order.months).toISOString();
      if (order.renews) order.subscription = subscriptionOf(order, order);
    }
    return order;
  }

  /** The code of an earlier order runs on: from its end, or from now where that has passed. */
  function renew(order) {
    const code = rootOf(order);
    const from = Math.max(Date.now(), Date.parse(code.expirationTime ?? '') || 0);
    code.expirationTime = addMonths(new Date(from), order.months).toISOString();
    order.expirationTime = code.expirationTime;
    order.accessCode = code.accessCode;
    code.subscription = order.renews ? subscriptionOf(order, code) : null;
  }

  /** The order that made a code: the order itself, or the one it renews. */
  const rootOf = (order) => (order.renewedOrderId ? memory.orders.find((o) => o.orderId === order.renewedOrderId) : order);

  const subscriptionOf = (order, code) => ({
    status: 'Active',
    months: order.months,
    paidUntilTime: code.expirationTime,
    nextPrice: order.laterPrice,
    currency: order.currency,
  });

  function addMonths(date, months) {
    const end = new Date(date);
    end.setUTCMonth(end.getUTCMonth() + months);
    return end;
  }

  /** A code's renewal as the API tells it: how its next payment stands is the switch's to say. */
  function subscriptionAnswer(subscription) {
    if (!subscription) return null;
    const isActive = subscription.status === 'Active';
    const isCharging = isActive && switches.renewal === 'charging';
    const isRefused = isActive && switches.renewal === 'refused';
    const day = 24 * 60 * 60 * 1000;
    const next = isRefused ? Date.now() + day : Date.parse(subscription.paidUntilTime) - day;
    return {
      status: subscription.status,
      months: subscription.months,
      paidUntilTime: subscription.paidUntilTime,
      isCharging,
      nextChargeTime: isActive && !isCharging ? new Date(next).toISOString() : null,
      nextPrice: subscription.nextPrice,
      currency: subscription.currency,
      hasPaymentProblem: isRefused,
    };
  }

  const orderAnswer = (order) => {
    settle(order);
    const open = memory.orders.find(
      (o) => o.renewedOrderId === order.orderId && ['AwaitingPayment', 'Processing'].includes(settle(o).status),
    );
    return {
      orderId: order.orderId,
      productId: order.productId,
      termId: order.termId,
      productName: order.productName,
      months: order.months,
      renews: order.paidAt === null || order.status === 'AwaitingPayment' ? null : order.renews,
      price: order.price,
      currency: order.currency,
      status: order.status,
      createdTime: order.createdTime,
      paidTime: order.paidAt === null || order.status === 'AwaitingPayment' ? null : new Date(order.paidAt).toISOString(),
      invoice: order.invoice ?? null,
      expirationTime: order.expirationTime,
      paymentUrl: order.paymentUrl,
      renewedOrderId: order.renewedOrderId,
      openRenewalId: open?.orderId ?? null,
      lastTermId: memory.orders.find((o) => o.paidAt !== null && o.status !== 'Canceled' && rootOf(o) === rootOf(order))?.termId ?? null,
      subscription: switches.store === 'none' ? subscriptionAnswer(rootOf(order).subscription) : null,
      store: switches.store === 'none' ? null : switches.store,
      isStoreTest: false,
    };
  };

  function act(name) {
    switch (name) {
      case 'expire-tokens':
        memory.tokenGeneration++;
        break;
      case 'end-sign-ins':
        memory.tokenGeneration++;
        memory.refreshTokens.clear();
        break;
      case 'cancel-unpaid':
        for (const order of memory.orders) {
          if (settle(order).status === 'AwaitingPayment' && order.paidAt === null) {
            order.status = 'Canceled';
            order.paymentUrl = null;
          }
        }
        break;
      case 'near-codes':
        for (const order of memory.orders) {
          if (settle(order).status !== 'Delivered') continue;
          order.expirationTime = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
          if (order.subscription) order.subscription = { ...order.subscription, paidUntilTime: order.expirationTime };
        }
        break;
      case 'end-codes':
        for (const order of memory.orders) {
          if (settle(order).status !== 'Delivered') continue;
          order.expirationTime = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
          if (order.subscription) order.subscription = { ...order.subscription, status: 'Ended', paidUntilTime: order.expirationTime };
        }
        break;
      case 'forget-customers':
        // their orders stay: a customer who is told again is the same one
        memory.forgotten = new Map([...memory.forgotten, ...memory.customers]);
        memory.customers.clear();
        break;
      case 'answer-tickets':
        tickets.answer(
          'Thank you for writing. We have switched your code on again.\n\nTry it now, and write here if it does not work.',
          shop.name,
        );
        break;
      case 'close-tickets':
        tickets.close();
        break;
      case 'reset':
        tickets.reset();
        memory.forgotten.clear();
        memory.customers.clear();
        memory.orders.length = 0;
        memory.invoices.length = 0;
        memory.requests.clear();
        memory.grants.clear();
        memory.refreshTokens.clear();
        memory.tokenGeneration++;
        Object.assign(switches, first);
        break;
      default:
        throw new Error(`No action "${name}". There are: ${ACTIONS.map((a) => a.name).join(', ')}`);
    }
  }

  // --- answers ---------------------------------------------------------------------------------------------------

  const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '600',
  };

  function send(res, status, type, body, headers = {}) {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...CORS, ...headers });
    res.end(body);
  }

  const json = (res, status, value) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value));
  const problem = (res, status, code, detail) =>
    send(res, status, 'application/problem+json; charset=utf-8', JSON.stringify({ status, code, detail }));
  const unauthorized = (res) => send(res, 401, 'text/plain; charset=utf-8', '', { 'WWW-Authenticate': 'Bearer error="invalid_token"' });
  const redirect = (res, address) => send(res, 303, 'text/plain; charset=utf-8', '', { Location: address });

  async function readBody(req, longest = 100_000) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > longest) throw new Error('The request is too long');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  async function readJson(req, longest) {
    try {
      const value = JSON.parse(await readBody(req, longest));
      return value !== null && typeof value === 'object' ? value : null;
    } catch {
      return null;
    }
  }

  /** A page of the mock's own. Dark in a dark system, as the shop is. */
  function page(res, status, title, body) {
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; --bg: #f5f6f8; --card: #fff; --text: #15171c; --muted: #5a6170; --line: #d9dce3; --accent: #3a4bd8; --on-accent: #fff; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0e1014; --card: #181b21; --text: #eceef2; --muted: #a4abb8; --line: #2c313b; --accent: #a9b4ff; --on-accent: #0e1014; } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { width: min(100%, 440px); padding: 32px; border: 1px solid var(--line); border-radius: 20px; background: var(--card); }
  main.wide { width: min(100%, 820px); }
  .tag { display: inline-block; margin: 0 0 16px; padding: 2px 10px; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); font-size: 13px; }
  h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.25; }
  h2 { margin: 28px 0 8px; font-size: 17px; }
  p { margin: 0 0 16px; color: var(--muted); }
  .amount { margin: 0 0 24px; color: var(--text); font-size: 32px; font-weight: 700; }
  form { margin: 0; }
  button { width: 100%; min-height: 48px; margin-top: 12px; border: 1px solid var(--accent); border-radius: 12px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; cursor: pointer; }
  button.quiet { border-color: var(--line); background: transparent; color: var(--text); }
  a { color: var(--accent); }
  code { font: 14px ui-monospace, Consolas, monospace; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td, th { padding: 8px 8px 8px 0; border-top: 1px solid var(--line); text-align: start; vertical-align: top; }
  .on { font-weight: 700; text-decoration: none; color: var(--text); }
  input { width: 90px; min-height: 32px; padding: 0 8px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: inherit; font: inherit; }
  td button { width: auto; min-height: 32px; margin: 0; padding: 0 12px; }
</style>
</head>
<body>
${body}
</body>
</html>`;
    send(res, status, 'text/html; charset=utf-8', html);
  }

  // --- the API ---------------------------------------------------------------------------------------------------

  async function api(req, res, url, parts) {
    if (switches.delay > 0) await sleep(switches.delay);
    if (switches.service === 'down') return send(res, 503, 'text/plain; charset=utf-8', 'Service Unavailable');

    // parts: ['api', 'shops', shopId, ...rest]
    if (parts[2] !== shop.shopId || switches.shop === 'closed') {
      return problem(res, 404, 'shop-not-found', 'No such shop, or it is not open.');
    }
    const route = `${req.method} /${parts.slice(3).join('/')}`;
    if (route === 'GET /icons/light') return send(res, 200, 'image/svg+xml', sampleIcon('#1b2a6b'));
    if (route === 'GET /icons/dark') return send(res, 200, 'image/svg+xml', sampleIcon('#c9d2ff'));

    if (route === 'GET /') return json(res, 200, shopAnswer());

    if (route === 'POST /quote') {
      const body = await readJson(req);
      const found = findTerm(body?.termId);
      if (!found) return problem(res, 404, 'term-not-found', 'No such term, or it is not sold any more.');
      if (typeof body.currency !== 'string' || body.currency === '') {
        return problem(res, 400, 'currency-not-chosen', 'The request names no currency.');
      }
      // the price of more time for a code is told to its customer alone
      const asking = body.renewedOrderId ? memory.customers.get(bearer(req)) : undefined;
      const named = memory.orders.find((o) => o.orderId === body.renewedOrderId && o.customerId === asking?.customerId);
      if (body.renewedOrderId && !named) return problem(res, 404, 'order-not-found', 'No such order.');
      const quote = priceOf(found.product, found.term, body.currency, body.promotionCode, named ? rootOf(named) : null);
      if (!quote) return problem(res, 404, 'price-not-found', 'The term has no price in this currency.');
      return json(res, 200, quote);
    }

    if (route === 'POST /customer/sign-in') {
      const body = await readJson(req);
      const claims = readJwt(body?.idToken);
      if (!claims || claims.aud !== CLIENT_ID || switches.signIn === 'invalid') {
        return problem(res, 400, 'sign-in-invalid', "The token is not the shop's, or has run out.");
      }
      if (claims.email_verified !== true) {
        return problem(res, 403, 'email-not-verified', 'The email address of the sign-in is not verified.');
      }
      let customer = memory.customers.get(claims.sub);
      if (!customer) {
        customer = memory.forgotten.get(claims.sub) ?? { customerId: randomUUID(), email: claims.email, name: claims.name ?? null };
        memory.customers.set(claims.sub, customer);
      }
      return json(res, 200, customer);
    }

    // every address below needs the customer
    const sub = bearer(req);
    if (sub === undefined) return unauthorized(res);
    const customer = memory.customers.get(sub);
    if (!customer) return problem(res, 404, 'customer-not-found', 'The sign-in was not told to the shop yet.');

    if (route === 'GET /customer') return json(res, 200, customer);

    if (route === 'POST /orders') {
      const body = await readJson(req);
      if (!isGuid(body?.requestId) || !isWebAddress(body?.returnUrl) || typeof body.price !== 'number') {
        return problem(res, 400, 'request-invalid', 'requestId is a GUID, returnUrl a web address and price a number.');
      }
      const fingerprint = JSON.stringify([
        body.termId,
        body.currency,
        body.price,
        body.steps ?? null,
        body.promotionCode ?? null,
        body.renewedOrderId ?? null,
      ]);
      const before = memory.requests.get(body.requestId);
      if (before) {
        return before.fingerprint === fingerprint && before.order.customerId === customer.customerId
          ? json(res, 200, orderAnswer(before.order))
          : problem(res, 409, 'request-id-used', 'The request id was used for another purchase.');
      }
      if (switches.order === 'not-available') {
        return problem(res, 503, 'order-not-available', "The shop can't deliver now. Nothing was charged.");
      }
      const found = findTerm(body.termId);
      const named = memory.orders.find((o) => o.orderId === body.renewedOrderId && o.customerId === customer.customerId);
      if (body.renewedOrderId && !named) return problem(res, 404, 'order-not-found', 'No such order.');
      const renewed = named ? rootOf(named) : null;
      const quote = found ? priceOf(found.product, found.term, body.currency, body.promotionCode, renewed) : null;
      if (!quote || switches.order === 'not-offered') {
        return problem(res, 409, 'order-not-offered', 'The term is not sold any more.');
      }
      if (
        quote.price !== body.price ||
        (body.months ?? quote.months) !== quote.months ||
        JSON.stringify(quote.canAutoRenew ? quote.steps : null) !== JSON.stringify(body.steps ?? null)
      ) {
        return problem(res, 409, 'order-price-changed', `The price is ${quote.price} ${quote.currency} now.`);
      }
      if (renewed) {
        const refusal = refusalOfRenewal(renewed, found);
        if (refusal) return problem(res, 409, refusal, 'The code is not renewed now. Nothing was charged.');
        // a code has one open renewal: one that was left unpaid is closed, and one that is paid refuses the next
        const open = memory.orders.find(
          (o) => o.renewedOrderId === renewed.orderId && ['AwaitingPayment', 'Processing'].includes(settle(o).status),
        );
        if (open && (open.paidAt !== null || open.status === 'Processing')) {
          return problem(res, 409, 'sale-still-running', 'A paid renewal of the code is still on its way.');
        }
        if (open) Object.assign(open, { status: 'Canceled', paymentUrl: null });
      }
      const orderId = randomUUID();
      const order = {
        orderId,
        customerId: customer.customerId,
        productId: found.product.productId,
        termId: found.term.termId,
        productName: found.product.name,
        months: found.term.months,
        canAutoRenew: quote.canAutoRenew,
        // the payment page says whether its payer chose so
        renews: false,
        laterPrice: quote.steps.at(-1).price,
        promotionId: quote.promotionId,
        renewedOrderId: renewed?.orderId ?? null,
        subscription: null,
        price: quote.price,
        currency: quote.currency,
        status: 'AwaitingPayment',
        createdTime: new Date().toISOString(),
        expirationTime: null,
        paymentUrl: `${publicUrl}/pay/${orderId}`,
        returnUrl: body.returnUrl,
        paidAt: null,
        accessCode: null,
      };
      // what costs nothing has no payment page
      if (order.price === 0) Object.assign(order, { paymentUrl: null, paidAt: Date.now() - switches.confirm - switches.delivery });
      memory.orders.unshift(order);
      memory.requests.set(body.requestId, { fingerprint, order });
      return json(res, 200, orderAnswer(order));
    }

    if (route === 'POST /customer/payment-methods') {
      const body = await readJson(req);
      if (!isWebAddress(body?.returnUrl)) return problem(res, 400, 'order-return-url-invalid', 'returnUrl is a web address.');
      return json(res, 200, { url: `${publicUrl}/pay/methods?back=${encodeURIComponent(body.returnUrl)}` });
    }

    const mine = memory.orders.filter((order) => order.customerId === customer.customerId);

    if (parts[3] === 'tickets') {
      const answer = await tickets.handle({
        method: req.method,
        path: parts.slice(4),
        query: url.searchParams,
        readJson: () => readJson(req, TICKET_BODY_SIZE),
        customer,
        isMyOrder: (orderId) => mine.some((order) => order.orderId === orderId),
        mode: switches.tickets,
      });
      if (answer?.code) return problem(res, answer.status, answer.code, 'The ticket was not written or not found.');
      if (answer?.file) return send(res, answer.status, 'application/octet-stream', answer.file);
      if (answer) return answer.body ? json(res, answer.status, answer.body) : send(res, answer.status, 'text/plain; charset=utf-8', '');
    }

    // a code's renewal: POST /orders/{orderId}/subscription/cancel or /resume
    if (parts[3] === 'orders' && parts[5] === 'subscription' && parts.length === 7 && req.method === 'POST') {
      const order = mine.find((o) => o.orderId === parts[4]);
      const subscription = order ? rootOf(order).subscription : null;
      if (!subscription || subscription.status === 'Ended') {
        return problem(res, 404, 'subscription-not-found', "This order's code does not renew by itself.");
      }
      if (parts[6] !== 'cancel' && parts[6] !== 'resume') return problem(res, 404, 'address-not-found', 'No such address.');
      subscription.status = parts[6] === 'cancel' ? 'Canceled' : 'Active';
      return json(res, 200, orderAnswer(order));
    }

    // the customer's invoices and credit notes, the newest first: the page token is how many came before
    if (route === 'GET /invoices') {
      for (const order of mine) settle(order);
      const asked = Number.parseInt(url.searchParams.get('count') ?? '', 10);
      const count = Number.isFinite(asked) ? Math.min(Math.max(asked, 1), 50) : 50;
      const start = Number.parseInt(url.searchParams.get('pageToken') ?? '0', 10);
      const invoices = memory.invoices.filter((x) => x.customerId === customer.customerId).map((x) => x.shown);
      const nextPageToken = start + count < invoices.length ? String(start + count) : null;
      return json(res, 200, { invoices: invoices.slice(start, start + count), nextPageToken });
    }

    if (route === 'GET /orders') {
      const before = url.searchParams.get('beforeOrderId');
      const asked = Number.parseInt(url.searchParams.get('count') ?? '', 10);
      const count = Number.isFinite(asked) ? Math.min(Math.max(asked, 1), 50) : 50;
      // a renewal is told with the code it renews
      const codes = mine.filter((order) => !order.renewedOrderId);
      const start = before ? codes.findIndex((order) => order.orderId === before) + 1 : 0;
      return json(res, 200, codes.slice(start, start + count).map(orderAnswer));
    }

    if (parts[3] === 'orders' && req.method === 'GET' && (parts.length === 5 || (parts.length === 6 && parts[5] === 'code'))) {
      const order = mine.find((o) => o.orderId === parts[4]);
      if (!order) return problem(res, 404, 'order-not-found', 'No such order.');
      if (parts.length === 5) return json(res, 200, orderAnswer(order));
      if (settle(order).status !== 'Delivered') return problem(res, 409, 'order-no-code', 'The order is not delivered.');
      if (switches.code === 'gone') return problem(res, 409, 'order-no-code', "This order's code is there no more.");
      return json(res, 200, {
        accessCode: order.accessCode,
        expirationTime: order.expirationTime,
        isEnabled: switches.code === 'enabled',
      });
    }

    return problem(res, 404, 'address-not-found', 'The customer API has no such address.');
  }

  // --- the sign-in service -----------------------------------------------------------------------------------------

  /** Reads an authorization request; a string says what is wrong with it. */
  function authorizeRequest(params) {
    if (params.get('response_type') !== 'code') return 'response_type must be "code".';
    if (params.get('client_id') !== CLIENT_ID) return `client_id must be "${CLIENT_ID}".`;
    if (!isWebAddress(params.get('redirect_uri'))) return 'redirect_uri must be a web address.';
    if (!params.get('code_challenge') || params.get('code_challenge_method') !== 'S256') {
      return 'PKCE is required: code_challenge with code_challenge_method "S256".';
    }
    if (!(params.get('scope') ?? '').split(' ').includes('openid')) return 'scope must hold "openid".';
    return {
      clientId: CLIENT_ID,
      redirectUri: params.get('redirect_uri'),
      scope: params.get('scope'),
      state: params.get('state'),
      nonce: params.get('nonce') ?? undefined,
      codeChallenge: params.get('code_challenge'),
    };
  }

  async function signInService(req, res, url, parts) {
    const route = `${req.method} /${parts.slice(1).join('/')}`;

    if (route === 'GET /.well-known/openid-configuration') {
      return json(res, 200, {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        end_session_endpoint: `${issuer}/end-session`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        code_challenge_methods_supported: ['S256'],
        scopes_supported: ['openid', 'email', 'profile', 'offline_access', SHOP_SCOPE],
        token_endpoint_auth_methods_supported: ['none'],
      });
    }

    if (route === 'GET /jwks') {
      return json(res, 200, { keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: keyId, use: 'sig', alg: 'RS256' }] });
    }

    if (route === 'GET /authorize') {
      const request = authorizeRequest(url.searchParams);
      if (typeof request === 'string') {
        return page(
          res,
          400,
          'Sign-in (mock)',
          `<main><p class="tag">Mock sign-in</p><h1>This sign-in request is not right</h1><p>${escapeHtml(request)}</p></main>`,
        );
      }
      return page(
        res,
        200,
        'Sign in (mock)',
        `<main>
<p class="tag">Mock sign-in</p>
<h1>Sign in to ${escapeHtml(shop.name)}</h1>
<p>This page stands in for the shop's sign-in service. It asks for no password.</p>
<form method="post" action="${escapeHtml(`${issuer}/authorize`)}">
<input type="hidden" name="request" value="${escapeHtml(url.searchParams.toString())}">
<button type="submit">Continue as ${escapeHtml(SARA.name)}</button>
<button type="submit" name="cancel" value="true">Cancel</button>
</form>
</main>`,
      );
    }

    if (route === 'POST /authorize') {
      const form = new URLSearchParams(await readBody(req));
      const request = authorizeRequest(new URLSearchParams(form.get('request') ?? ''));
      if (typeof request === 'string') return send(res, 400, 'text/plain; charset=utf-8', request);
      const back = new URL(request.redirectUri);
      if (form.has('cancel')) {
        back.searchParams.set('error', 'access_denied');
      } else {
        const code = randomBytes(24).toString('base64url');
        memory.grants.set(code, { ...request, sub: SARA.sub, time: seconds(), expires: Date.now() + 60_000 });
        back.searchParams.set('code', code);
      }
      if (request.state) back.searchParams.set('state', request.state);
      return redirect(res, back.href);
    }

    if (route === 'POST /token') {
      const form = new URLSearchParams(await readBody(req));
      const refuse = (description) => json(res, 400, { error: 'invalid_grant', error_description: description });

      if (form.get('grant_type') === 'authorization_code') {
        const grant = memory.grants.get(form.get('code'));
        memory.grants.delete(form.get('code'));
        if (!grant || grant.expires < Date.now()) return refuse('The code is not known, was used, or has run out.');
        if (grant.clientId !== form.get('client_id') || grant.redirectUri !== form.get('redirect_uri')) {
          return refuse('client_id or redirect_uri is not the one of the sign-in.');
        }
        const challenge = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        if (challenge !== grant.codeChallenge) return refuse('code_verifier does not fit the code_challenge.');
        return json(res, 200, tokensFor(grant, true));
      }

      if (form.get('grant_type') === 'refresh_token') {
        const signIn = memory.refreshTokens.get(form.get('refresh_token'));
        if (!signIn) return refuse('The refresh token is not known, or the sign-in has ended.');
        return json(res, 200, tokensFor(signIn, false));
      }

      return json(res, 400, { error: 'unsupported_grant_type' });
    }

    if (route === 'GET /end-session') {
      const claims = readJwt(url.searchParams.get('id_token_hint'));
      for (const [token, signIn] of memory.refreshTokens) {
        if (!claims || signIn.sub === claims.sub) memory.refreshTokens.delete(token);
      }
      const back = url.searchParams.get('post_logout_redirect_uri');
      if (isWebAddress(back)) {
        const address = new URL(back);
        if (url.searchParams.get('state')) address.searchParams.set('state', url.searchParams.get('state'));
        return redirect(res, address.href);
      }
      return page(res, 200, 'Signed out (mock)', '<main><p class="tag">Mock sign-in</p><h1>You are signed out</h1></main>');
    }

    return send(res, 404, 'text/plain; charset=utf-8', 'The mock sign-in has no such address.');
  }

  // --- the payment page --------------------------------------------------------------------------------------------

  async function paymentPage(req, res, url, parts) {
    if (parts[1] === 'methods') {
      const back = url.searchParams.get('back') ?? '';
      return page(
        res,
        200,
        'Payment methods (mock)',
        `<main><p class="tag">Mock payment page</p><h1>Your payment methods</h1><p>Visa ending in 4242</p>${
          isWebAddress(back) ? `<p><a href="${escapeHtml(back)}">Back to the shop</a></p>` : ''
        }</main>`,
      );
    }
    // an invoice's page, for whoever has its address, in the shop's language there
    if (parts[1] === 'invoices') {
      const invoice = memory.invoices.find((x) => x.shown.number === parts[2])?.shown;
      return page(
        res,
        invoice ? 200 : 404,
        'Invoice (mock)',
        `<main><p class="tag">Mock payment page, ${escapeHtml(url.searchParams.get('lang') ?? 'no language')}</p><h1>${
          invoice ? `${escapeHtml(invoice.kind)} ${escapeHtml(invoice.number)}` : 'No such invoice'
        }</h1></main>`,
      );
    }
    const order = memory.orders.find((o) => o.orderId === parts[1]);
    if (!order) {
      return page(res, 404, 'Payment (mock)', '<main><p class="tag">Mock payment page</p><h1>No such payment</h1></main>');
    }
    const back = `${order.returnUrl}${order.orderId}`;

    if (req.method === 'POST' && parts[2] === 'pay') {
      const form = new URLSearchParams(await readBody(req));
      if (settle(order).status === 'AwaitingPayment' && order.paidAt === null) {
        order.paidAt = Date.now();
        order.renews = form.get('choice') === 'recurring';
      }
      return redirect(res, back);
    }
    if (req.method === 'POST' && parts[2] === 'cancel') return redirect(res, back);

    if (settle(order).status !== 'AwaitingPayment' || order.paidAt !== null) {
      return page(
        res,
        200,
        'Payment (mock)',
        `<main><p class="tag">Mock payment page</p><h1>This payment is closed</h1><p><a href="${escapeHtml(back)}">Back to the shop</a></p></main>`,
      );
    }
    const amount = new Intl.NumberFormat('en', { style: 'currency', currency: order.currency }).format(order.price);
    const months = order.months === 1 ? '1 month' : `${order.months} months`;
    return page(
      res,
      200,
      'Payment (mock)',
      `<main>
<p class="tag">Mock payment page</p>
<h1>${escapeHtml(shop.name)}</h1>
<p>${escapeHtml(order.productName)}, ${escapeHtml(months)}</p>
<p class="amount">${escapeHtml(amount)}</p>
<form method="post" action="${escapeHtml(`${publicUrl}/pay/${order.orderId}/pay`)}">${
        order.canAutoRenew && switches.autoRenew === 'choice'
          ? `<button type="submit" name="choice" value="recurring">Recurring Payment</button>
<button type="submit" name="choice" value="once" class="quiet">One-Time Payment</button>`
          : `<button type="submit">Pay ${escapeHtml(amount)}</button>`
      }</form>
<form method="post" action="${escapeHtml(`${publicUrl}/pay/${order.orderId}/cancel`)}"><button type="submit" class="quiet">Cancel</button></form>
</main>`,
    );
  }

  // --- the switches' page ------------------------------------------------------------------------------------------

  function controlPage(res, said) {
    const rows = SWITCHES.map((s) => {
      const value = s.values
        ? s.values
            .map((v) =>
              v === switches[s.name]
                ? `<span class="on">${escapeHtml(v)}</span>`
                : `<a href="/mock/set?${s.name}=${encodeURIComponent(v)}">${escapeHtml(v)}</a>`,
            )
            .join(' &middot; ')
        : `<form method="get" action="/mock/set"><input name="${s.name}" value="${escapeHtml(switches[s.name])}" inputmode="numeric" aria-label="${escapeHtml(s.name)}"> <button type="submit" class="quiet">Set</button></form>`;
      return `<tr><th scope="row"><code>${escapeHtml(s.name)}</code></th><td>${value}</td><td>${escapeHtml(s.about)}</td></tr>`;
    }).join('\n');
    const actions = ACTIONS.map(
      (a) =>
        `<tr><th scope="row"><a href="/mock/do?action=${a.name}"><code>${escapeHtml(a.name)}</code></a></th><td>${escapeHtml(a.about)}</td></tr>`,
    ).join('\n');
    const orders = memory.orders
      .map(
        (o) =>
          `<tr><td><code>${escapeHtml(o.orderId)}</code></td><td>${escapeHtml(o.productName)}, ${o.months}</td><td>${escapeHtml(settle(o).status)}</td></tr>`,
      )
      .join('\n');
    page(
      res,
      200,
      'Mock of the customer API',
      `<main class="wide">
<p class="tag">Mock of the customer API</p>
<h1>${escapeHtml(shop.name)}</h1>
<p>The shop's id is <code>${escapeHtml(shop.shopId)}</code>. The API is at <code>${escapeHtml(publicUrl)}</code>.</p>
${said ? `<p><strong>${escapeHtml(said)}</strong></p>` : ''}
<h2>Switches</h2>
<table>${rows}</table>
<h2>At once</h2>
<table>${actions}</table>
<h2>Promotion codes to try</h2>
<p><code>WELCOME</code> is applied (not on the 12 months of Premium, where the Launch price is better: NotBetter). <code>FAMILY10</code> is for the Family product only (NotForThisPurchase elsewhere).
<code>SOON</code> NotStarted, <code>ENDED</code> Ended, <code>USEDUP</code> UsedUp, <code>VIP</code> NotForThisBuyer, anything else Unknown.</p>
<h2>Orders</h2>
${orders ? `<table>${orders}</table>` : '<p>None yet.</p>'}
</main>`,
    );
  }

  function control(req, res, url, parts) {
    try {
      if (parts[1] === 'set') {
        for (const [name, value] of url.searchParams) set(name, value);
        return controlPage(res, 'Set.');
      }
      if (parts[1] === 'do') {
        act(url.searchParams.get('action') ?? '');
        return controlPage(res, 'Done.');
      }
      if (parts[1] === 'state') return json(res, 200, { switches, orders: memory.orders.map(orderAnswer) });
      return controlPage(res, '');
    } catch (error) {
      return controlPage(res, error.message);
    }
  }

  // --- the server --------------------------------------------------------------------------------------------------

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', publicUrl);
    const parts = url.pathname.split('/').filter(Boolean);
    res.on('finish', () => log(`${req.method} ${url.pathname} ${res.statusCode}`));

    let answer;
    if (req.method === 'OPTIONS') answer = send(res, 204, 'text/plain; charset=utf-8', '');
    else if (parts[0] === 'api' && parts[1] === 'shops') answer = api(req, res, url, parts);
    else if (parts[0] === 'id') answer = signInService(req, res, url, parts);
    else if (parts[0] === 'pay') answer = paymentPage(req, res, url, parts);
    else if (parts[0] === 'mock' || parts.length === 0) answer = control(req, res, url, parts);
    else answer = send(res, 404, 'text/plain; charset=utf-8', 'The mock has no such address.');

    Promise.resolve(answer).catch((error) => {
      if (!res.headersSent) send(res, 500, 'text/plain; charset=utf-8', `The mock failed: ${error.message}`);
      else res.end();
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });

  return {
    url: publicUrl,
    /** The sample shop, as the mock keeps it: change it to try another brand or other products. */
    shop,
    /** The promotion codes, by the code as typed in capitals. */
    codes,
    /** The switches as they are now. */
    switches,
    set,
    act,
    /** The orders so far, the newest first. */
    orders: memory.orders,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}

// Run as a program: `node tools/mock-api.mjs`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fromEnvironment = {};
  for (const s of SWITCHES) {
    const value = process.env[`MOCK_${s.name.toUpperCase()}`];
    if (value !== undefined) fromEnvironment[s.name] = value;
  }
  try {
    const mock = await startMock({
      port: Number(process.env.MOCK_PORT ?? DEFAULT_PORT),
      publicUrl: process.env.MOCK_PUBLIC_URL,
      switches: fromEnvironment,
    });
    console.log(`The mock of the customer API is on ${mock.url}`);
    console.log(`Its switches for the unhappy paths: ${mock.url}/mock`);
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? 'The port is in use: is the mock running already?' : error.message);
    process.exit(1);
  }
}
