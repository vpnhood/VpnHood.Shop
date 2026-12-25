import { InjectionToken } from '@angular/core';
import { ShopConfig } from '../config';
import { DESIGN_SCHEMA } from '../design/design-schema';

/**
 * A preview: the shop in a frame of a page that designs it, which says what it shows. Nothing here reaches a service:
 * the shop, its design and its language come by message from that page, and what would need a customer or a payment is
 * not done.
 *
 * The messages, each an object with `channel: "shop-preview"` and a `type`:
 *
 *   to the page that frames it    `ready { format }`, once, as the page is there
 *                                 `shown { path }`, each time the preview shows another page
 *   from it                       `open { shop, sample, design, language, look }`, in answer to `ready`
 *                                 `shop { shop, sample }`, `design { design }`, `language { language }`, `page { page }`,
 *                                 `look { look }`
 *
 * `shop` is what the customer API says of a shop (docs/customer-api.md, "The shop"). `sample` is optional: the name of
 * one of the catalogues that the build carries (`design/samples`), shown in the place of the shop's own products, to
 * try a layout on. `design` is a design's file. `page` is one of PREVIEW_PAGES. `look` is `light` or `dark`: the look of
 * the visitor's system that the preview is to show, for a shop that follows it; null for the browser's own.
 */
const CHANNEL = 'shop-preview';

/** The pages a preview can be told to show. */
export const PREVIEW_PAGES = ['plans', 'product', 'checkout', 'download'] as const;
export type PreviewPage = (typeof PREVIEW_PAGES)[number];

/** The samples of a shop that the build carries, by how many products each has. */
export const PREVIEW_SAMPLES = ['one', 'three', 'twelve'] as const;

/** A page that frames the preview and has not said what to show by then is given up. */
const OPEN_TIMEOUT_MS = 10_000;

/** Where a preview's API calls seem to go: none leaves the page (preview-backend.ts). */
export const PREVIEW_CONFIG = (base: string): ShopConfig => ({ apiUrl: new URL('preview-api', base).href, shopId: 'preview' });

/** The look of a visitor's system as a preview shows it; null for the browser's own. */
export type PreviewLook = 'light' | 'dark' | null;

export interface PreviewOpen {
  readonly shop: unknown;
  readonly sample: string | null;
  readonly design: unknown;
  readonly language: string | null;
  readonly look: PreviewLook;
}

export type PreviewChange =
  | { readonly type: 'shop'; readonly shop: unknown; readonly sample: string | null }
  | { readonly type: 'design'; readonly design: unknown }
  | { readonly type: 'language'; readonly language: string }
  | { readonly type: 'look'; readonly look: PreviewLook }
  | { readonly type: 'page'; readonly page: PreviewPage };

/** The preview's link to the page that frames it; null in a shop, which is none. */
export const SHOP_PREVIEW = new InjectionToken<PreviewLink | null>('shop.preview', { factory: () => null });

/**
 * The link to the page that frames a preview. A message counts only from that page's own window, at one of the origins
 * that the preview's configuration names; once one of them has opened the preview, only from that one.
 */
export class PreviewLink {
  private parent: string | null = null;
  private opened: ((open: PreviewOpen | null) => void) | null = null;
  private changed: ((change: PreviewChange) => void) | null = null;
  // what came while the app was starting: kept for whoever listens first
  private readonly waiting: PreviewChange[] = [];

  /** What the customer API would say of the shop that the preview shows. */
  shop: unknown = null;

  /** The language that the page which frames the preview asked for. */
  language: string | null = null;

  /** The system's look that it asked for. */
  look: PreviewLook = null;

  constructor(
    private readonly view: Window,
    private readonly parents: readonly string[],
  ) {
    view.addEventListener('message', (event: MessageEvent) => this.receive(event));
  }

  /** Says that the page is there, and waits to be told what to show. Null where nobody frames it, or nobody answers. */
  open(): Promise<PreviewOpen | null> {
    if (this.view.parent === this.view) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = this.view.setTimeout(() => this.opened?.(null), OPEN_TIMEOUT_MS);
      this.opened = (open) => {
        this.opened = null;
        this.view.clearTimeout(timer);
        resolve(open);
      };
      // nothing of anybody's is in it, so whoever frames the page may know that it is there
      this.view.parent.postMessage({ channel: CHANNEL, type: 'ready', format: DESIGN_SCHEMA.format }, '*');
    });
  }

  /** What the page that frames the preview changes from then on, with what it changed while the app was starting. */
  onChange(handler: (change: PreviewChange) => void): void {
    this.changed = handler;
    for (const change of this.waiting.splice(0)) handler(change);
  }

  /** Tells the page that frames the preview which page shows now, by its path in the shop. */
  tellShown(path: string): void {
    if (this.parent) this.view.parent.postMessage({ channel: CHANNEL, type: 'shown', path }, this.parent);
  }

  private change(change: PreviewChange): void {
    if (this.changed) this.changed(change);
    else this.waiting.push(change);
  }

  private receive(event: MessageEvent): void {
    if (event.source !== this.view.parent || !this.parents.includes(event.origin)) return;
    if (this.parent !== null && event.origin !== this.parent) return;
    const message: unknown = event.data;
    if (!isRecord(message) || message['channel'] !== CHANNEL) return;

    const language = typeof message['language'] === 'string' ? message['language'] : null;
    const sample = typeof message['sample'] === 'string' ? message['sample'] : null;
    const look = message['look'] === 'light' || message['look'] === 'dark' ? message['look'] : null;
    switch (message['type']) {
      case 'open':
        this.parent = event.origin;
        if (this.opened) {
          this.opened({ shop: message['shop'], sample, design: message['design'], language, look });
          return;
        }
        // opened anew, as by a page that began again: everything it names is changed
        this.change({ type: 'shop', shop: message['shop'], sample });
        this.change({ type: 'design', design: message['design'] });
        this.change({ type: 'look', look });
        if (language) this.change({ type: 'language', language });
        return;
      case 'shop':
        this.change({ type: 'shop', shop: message['shop'], sample });
        return;
      case 'design':
        this.change({ type: 'design', design: message['design'] });
        return;
      case 'language':
        if (language) this.change({ type: 'language', language });
        return;
      case 'look':
        this.change({ type: 'look', look });
        return;
      case 'page': {
        const page = PREVIEW_PAGES.find((known) => known === message['page']);
        if (page) this.change({ type: 'page', page });
        return;
      }
    }
  }
}

/**
 * The shop a preview was told to show, as the customer API would say it: the answer itself, with the products and
 * currencies of a sample where the message names one, read from the build's own files.
 */
export async function readPreviewShop(shop: unknown, sample: string | null, base: string): Promise<unknown> {
  const known = PREVIEW_SAMPLES.find((name) => name === sample);
  if (!known || !isRecord(shop)) return shop;
  const response = await fetch(new URL(`design/samples/${known}.json`, base));
  if (!response.ok) throw new Error(`The sample "${known}" answered ${response.status}`);
  const catalogue: unknown = await response.json();
  return isRecord(catalogue) ? { ...shop, currencies: catalogue['currencies'], products: catalogue['products'] } : shop;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
