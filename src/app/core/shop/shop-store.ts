import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { Shop } from '../api/models';
import { readProblem } from '../api/problem';
import { ShopApi } from '../api/shop-api';
import { SHOP_CONFIG } from '../config';
import { Look } from '../design/look';
import { applyContentSecurityPolicy, contentSecurityPolicy } from '../security/csp';
import { safeUrl } from '../security/safe-url';
import { readStored, store } from '../util/storage';

export type ShopState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly shop: Shop }
  /** No such shop, or it is not open. */
  | { readonly kind: 'not-found' }
  /** The service does not answer, or the page has no configuration. */
  | { readonly kind: 'unreachable' };

/** The customer's choice of currency, kept for their next visit. */
const CURRENCY_KEY = 'shop.currency';

/** How much the plans page held at the last visit, kept so that the next one draws its loading shapes at that size. */
const SHAPE_KEY = 'shop.shape';

/** The plans page in numbers: what its loading shapes need to stand where the plans will. */
export interface PlansShape {
  /** Whether the shop has more than one product: each then has a heading of its own. */
  readonly several: boolean;
  /** How many terms the first product has. */
  readonly terms: number;
  /** Whether a term of the first product has a promotion: its card is then a line higher. */
  readonly promotion: boolean;
  /** Whether that promotion is over at some payment: its card then says what follows, in one line more. */
  readonly later: boolean;
}

// One product with three terms is the common case, and what a first visit is drawn for.
const USUAL_SHAPE: PlansShape = { several: false, terms: 3, promotion: false, later: false };

/** The shop the page is for: everything `GET /api/shops/{shopId}` says about it. */
@Injectable({ providedIn: 'root' })
export class ShopStore {
  private readonly api = inject(ShopApi);
  private readonly config = inject(SHOP_CONFIG);
  private readonly document = inject(DOCUMENT);
  private readonly look = inject(Look);
  private readonly chosenCurrency = signal(readStored('local', CURRENCY_KEY));
  private reading: Promise<Shop | null> | null = null;

  readonly state = signal<ShopState>({ kind: 'loading' });

  /** The size of the plans page at the last visit, for the shapes that stand in while the shop loads. */
  readonly shape: PlansShape = readShape();

  /** The shop; null while it loads and when it is not there. */
  readonly shop = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.shop : null;
  });

  /** The currency the prices show in: the customer's choice where the shop has it, else the shop's first. */
  readonly currency = computed(() => {
    const currencies = this.shop()?.currencies ?? [];
    const chosen = this.chosenCurrency();
    return chosen && currencies.includes(chosen) ? chosen : (currencies[0] ?? null);
  });

  /** Whether the shop's app has a page here (the download page), as a shop's own app has. */
  readonly hasDownloads = computed(() => (this.shop()?.app?.downloads.length ?? 0) > 0);

  /** Where the customers get the app elsewhere: its page in a store, or the seller's own. */
  readonly appAddress = computed(() => safeUrl(this.shop()?.appUrl, this.document.baseURI));

  /** Asks the API for the shop. Also what "Try again" does. */
  load(): Promise<Shop | null> {
    this.state.set({ kind: 'loading' });
    this.reading = this.read();
    return this.reading;
  }

  /** The shop once it is here; fails when it is not there. */
  async ready(): Promise<Shop> {
    const shop = await (this.reading ?? this.load());
    if (!shop) throw new Error('The shop is not there');
    return shop;
  }

  chooseCurrency(currency: string): void {
    this.chosenCurrency.set(currency);
    store('local', CURRENCY_KEY, currency);
  }

  private async read(): Promise<Shop | null> {
    if (!this.config) {
      this.state.set({ kind: 'unreachable' });
      return null;
    }
    try {
      const shop = await this.api.shop();
      if (!looksLikeShop(shop)) throw new Error('The answer is not a shop');

      // Before anything of the shop is drawn: from here on the page calls the API and the sign-in only.
      applyContentSecurityPolicy(this.document, contentSecurityPolicy(this.document.baseURI, this.config.apiUrl, shop.signIn.issuer));
      this.look.applyBrand(shop);
      store('local', SHAPE_KEY, JSON.stringify(shapeOf(shop)));
      this.state.set({ kind: 'ready', shop });
      return shop;
    } catch (error) {
      this.state.set({ kind: readProblem(error).status === 404 ? 'not-found' : 'unreachable' });
      return null;
    }
  }
}

function shapeOf(shop: Shop): PlansShape {
  const first = shop.products[0];
  const prices = first?.terms.flatMap((term) => term.prices) ?? [];
  return {
    several: shop.products.length > 1,
    terms: first?.terms.length ?? 0,
    promotion: prices.some((price) => price.promotionLabel),
    later: first?.canAutoRenew === true && prices.some((price) => price.steps.length > 1),
  };
}

function readShape(): PlansShape {
  try {
    const kept = JSON.parse(readStored('local', SHAPE_KEY) ?? 'null') as Partial<PlansShape> | null;
    if (typeof kept?.several !== 'boolean' || typeof kept.terms !== 'number') return USUAL_SHAPE;
    // a few cards at most: the shapes are a hint, not a page of their own
    return {
      several: kept.several,
      terms: Math.min(Math.max(Math.round(kept.terms), 1), 6),
      promotion: kept.promotion === true,
      later: kept.later === true,
    };
  } catch {
    return USUAL_SHAPE;
  }
}

/** Whether an answer has what the page can't do without. Anything else is treated as the service not answering. */
function looksLikeShop(value: unknown): value is Shop {
  if (typeof value !== 'object' || value === null) return false;
  const shop = value as Partial<Shop>;
  return (
    typeof shop.name === 'string' &&
    Array.isArray(shop.currencies) &&
    Array.isArray(shop.products) &&
    typeof shop.signIn?.issuer === 'string' &&
    typeof shop.signIn.clientId === 'string'
  );
}
