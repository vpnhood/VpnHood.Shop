import { Product, Shop, Term, TermPrice } from '../../core/api/models';
import { strikePrice } from '../../core/format/format';
import { renewalTerms } from '../../core/format/renewal';
import { I18n } from '../../core/i18n/i18n';

/** A term as its card shows it: every text ready, in the page's language and the chosen currency. */
export interface TermView {
  readonly termId: string;
  /** "12 months" */
  readonly duration: string;
  readonly featured: boolean;
  readonly price: string;
  /** The price struck through beside it; null when the price is no reduction. */
  readonly was: string | null;
  /** The price a month, for a term longer than one. */
  readonly monthly: string | null;
  /** The promotion's own words. */
  readonly promotion: string | null;
  /** "Save 44%": how much less it costs a month than the product's shortest length; null where it costs no less. */
  readonly saving: string | null;
  /** What each term costs once an offer is over; null where the price stays, or nothing renews. */
  readonly after: string | null;
  /** Whether its button is the filled one: the featured term's, or every term's where none is featured. */
  readonly strong: boolean;
}

export interface ProductView {
  readonly productId: string;
  readonly name: string;
  readonly description: string | null;
  readonly terms: readonly TermView[];
  /** Its codes never renew by themselves: said once under the cards. */
  readonly payOnce: boolean;
}

/** A product as one line of a long list: its name, and where its prices begin. */
export interface RowView {
  readonly productId: string;
  readonly name: string;
  readonly description: string | null;
  /** The length that costs the least. */
  readonly termId: string;
  /** Whether that is the only length it is sold for: its line then leads straight to the checkout. */
  readonly single: boolean;
  /** "From $5.00", or the price itself for a product of one length; a month, where the shop's prices lead with that. */
  readonly lead: string;
  /** The length that the lead is the price of: "1 month". */
  readonly detail: string;
  /** The promotion's own words, where that length has one. */
  readonly promotion: string | null;
  /** What that length costs once an offer is over; null where the price stays, or nothing renews. */
  readonly after: string | null;
  /** Its codes never renew by themselves. */
  readonly payOnce: boolean;
}

interface Priced {
  readonly term: Term;
  readonly price: TermPrice;
}

/** What the views need of the page's language: its words and its formats. */
type PageFormats = Pick<I18n, 'money' | 'months' | 'number' | 'percent' | 'pick' | 't'>;

/** A product's terms that have a price in the currency, each with that price. */
function pricedTerms(product: Product, currency: string): Priced[] {
  return product.terms.flatMap((term): Priced[] => {
    const price = term.prices.find((p) => p.currency === currency);
    return price ? [{ term, price }] : [];
  });
}

/**
 * The products as the plans page shows them: each with the terms that have a price in the currency. A product without such a
 * term is left out, and so is every other one where a code of `productId` is to run on.
 */
export function plansOf(shop: Shop, currency: string, i18n: PageFormats, productId?: string): ProductView[] {
  const products: ProductView[] = [];
  for (const product of shop.products) {
    if (productId && product.productId !== productId) continue;
    const priced = pricedTerms(product, currency);
    if (priced.length === 0) continue;

    const anyFeatured = priced.some(({ term }) => term.isFeatured);
    // the terms come by their length: the first is the one that the longer ones are held against
    const [shortest] = priced;
    products.push({
      productId: product.productId,
      name: i18n.pick(product.name, product.nameTranslations),
      description: product.description ? i18n.pick(product.description, product.descriptionTranslations) : null,
      payOnce: !product.canAutoRenew,
      terms: priced.map(({ term, price }) => {
        const was = strikePrice(price);
        return {
          termId: term.termId,
          duration: i18n.months(term.months),
          featured: term.isFeatured,
          price: i18n.money(price.price, currency),
          was: was === null ? null : i18n.money(was, currency),
          monthly: term.months > 1 ? i18n.money(price.monthlyPrice, currency) : null,
          promotion: price.promotionLabel ? i18n.pick(price.promotionLabel, price.promotionLabelTranslations) : null,
          saving: shortest ? savingOf({ term, price }, shortest, i18n) : null,
          after: product.canAutoRenew ? afterOf(term, price, i18n) : null,
          strong: term.isFeatured || !anyFeatured,
        };
      }),
    });
  }
  return products;
}

/**
 * The products as lines, for a shop with many: each with the least that one of its lengths costs, and that length. With
 * `monthly`, a shop whose prices lead with the price a month, it is the least that one of them costs a month. A product
 * without a price in the currency is left out.
 */
export function rowsOf(shop: Shop, currency: string, i18n: PageFormats, monthly = false): RowView[] {
  const rows: RowView[] = [];
  for (const product of shop.products) {
    const [first, ...others] = pricedTerms(product, currency);
    if (!first) continue;

    // the first of two that cost the same: the shorter one, as the terms come by their length
    const cost = ({ price }: Priced): number => (monthly ? price.monthlyPrice : price.price);
    const least = others.reduce((best, next) => (cost(next) < cost(best) ? next : best), first);
    const single = others.length === 0;
    rows.push({
      productId: product.productId,
      name: i18n.pick(product.name, product.nameTranslations),
      description: product.description ? i18n.pick(product.description, product.descriptionTranslations) : null,
      termId: least.term.termId,
      single,
      lead: leadOf(least, single, monthly, currency, i18n),
      detail: i18n.months(least.term.months),
      promotion: least.price.promotionLabel ? i18n.pick(least.price.promotionLabel, least.price.promotionLabelTranslations) : null,
      after: product.canAutoRenew ? afterOf(least.term, least.price, i18n) : null,
      payOnce: !product.canAutoRenew,
    });
  }
  return rows;
}

/** Where a line's prices begin: the least of its lengths, as what is paid or as what that makes a month. */
function leadOf(least: Priced, single: boolean, monthly: boolean, currency: string, i18n: PageFormats): string {
  // one month costs what it costs a month: its price says both
  if (!monthly || (single && least.term.months === 1)) {
    const price = i18n.money(least.price.price, currency);
    return single ? price : i18n.t('plans.from', { price });
  }

  const price = i18n.money(least.price.monthlyPrice, currency);
  return i18n.t(single ? 'plans.per_month' : 'plans.from_per_month', { price });
}

/**
 * How much less a length costs a month than the product's shortest one, in whole per cent and never rounded up; null
 * where it costs no less.
 */
function savingOf(longer: Priced, shortest: Priced, i18n: PageFormats): string | null {
  const reference = shortest.price.monthlyPrice;
  if (longer.term.months <= shortest.term.months || reference <= 0) return null;

  // a hair's breadth is added before the fraction is cut: 10% must not come out of the division as 9.999…
  const percent = Math.floor(((reference - longer.price.monthlyPrice) / reference) * 100 + 1e-9);
  return percent >= 1 ? i18n.t('plans.save', { percent: i18n.percent(percent) }) : null;
}

/** What each term costs once an offer is over. */
function afterOf(term: Term, price: TermPrice, i18n: Pick<I18n, 'money' | 'months' | 'number' | 't'>): string | null {
  const { rate, offered } = renewalTerms(price, term.months, i18n);
  if (offered === null) return null;
  return offered === 1 ? i18n.t('plans.then', { rate }) : i18n.t('plans.then_after', { count: i18n.number(offered), rate });
}
