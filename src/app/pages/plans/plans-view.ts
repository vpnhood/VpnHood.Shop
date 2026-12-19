import { Shop } from '../../core/api/models';
import { strikePrice } from '../../core/format/format';
import { I18n } from '../../core/i18n/i18n';

/** A term as its card shows it: every text ready, in the page's language and the chosen currency. */
export interface TermView {
  readonly termId: string;
  /** "12 months" */
  readonly duration: string;
  readonly featured: boolean;
  readonly renews: boolean;
  readonly price: string;
  /** The price struck through beside it; null when the price is no reduction. */
  readonly was: string | null;
  /** The price a month, for a term longer than one. */
  readonly monthly: string | null;
  /** The promotion's own words. */
  readonly promotion: string | null;
  /** Whether its button is the filled one: the featured term's, or every term's where none is featured. */
  readonly strong: boolean;
}

export interface ProductView {
  readonly productId: string;
  readonly name: string;
  readonly description: string | null;
  readonly terms: readonly TermView[];
  /** No term of it renews: said once under the cards. */
  readonly payOnce: boolean;
}

/**
 * The products as the plans page shows them: each with the terms that have a price in the currency. A product
 * without such a term is left out.
 */
export function plansOf(shop: Shop, currency: string, i18n: Pick<I18n, 'money' | 'months' | 'pick'>): ProductView[] {
  const products: ProductView[] = [];
  for (const product of shop.products) {
    const priced = product.terms.flatMap((term) => {
      const price = term.prices.find((p) => p.currency === currency);
      return price ? [{ term, price }] : [];
    });
    if (priced.length === 0) continue;

    const anyFeatured = priced.some(({ term }) => term.isFeatured);
    products.push({
      productId: product.productId,
      name: i18n.pick(product.name, product.nameTranslations),
      description: product.description ? i18n.pick(product.description, product.descriptionTranslations) : null,
      payOnce: priced.every(({ term }) => !term.renews),
      terms: priced.map(({ term, price }) => {
        const was = strikePrice(price);
        return {
          termId: term.termId,
          duration: i18n.months(term.months),
          featured: term.isFeatured,
          renews: term.renews,
          price: i18n.money(price.price, currency),
          was: was === null ? null : i18n.money(was, currency),
          monthly: term.months > 1 ? i18n.money(price.monthlyPrice, currency) : null,
          promotion: price.promotionLabel ? i18n.pick(price.promotionLabel, price.promotionLabelTranslations) : null,
          strong: term.isFeatured || !anyFeatured,
        };
      }),
    });
  }
  return products;
}
