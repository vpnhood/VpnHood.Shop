import { Shop, Term, TermPrice } from '../../core/api/models';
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
  /** What follows the first payment; null where the page says once, for all its cards, that nothing does. */
  readonly after: string | null;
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
  /** It is sold in both kinds, so the customer chooses whether their code renews. */
  readonly hasChoice: boolean;
}

/** What the plans page shows of the shop. */
export interface PlansChoice {
  /** Whether the code is to renew by itself, where a product is sold in both kinds. */
  readonly autoRenew: boolean;
  /** The one product that renews the customer's code; every product for a new code. */
  readonly productId?: string | undefined;
}

interface Priced {
  readonly term: Term;
  readonly price: TermPrice;
}

/**
 * The products as the plans page shows them: each with the terms that have a price in the currency, one card for a
 * length. A product without such a term is left out.
 */
export function plansOf(
  shop: Shop,
  currency: string,
  i18n: Pick<I18n, 'money' | 'months' | 'number' | 'pick' | 't'>,
  choice: PlansChoice,
): ProductView[] {
  const products: ProductView[] = [];
  for (const product of shop.products) {
    if (choice.productId && product.productId !== choice.productId) continue;
    const priced = product.terms.flatMap((term): Priced[] => {
      const price = term.prices.find((p) => p.currency === currency);
      return price ? [{ term, price }] : [];
    });
    if (priced.length === 0) continue;

    const hasChoice = new Set(priced.map(({ term }) => term.renews)).size === 2;
    const shown = hasChoice ? chosenOf(priced, choice.autoRenew) : priced;

    // the shop's best pick is a length: it stays the best pick in the other kind
    const featured = priced.find(({ term }) => term.isFeatured)?.term.months;
    const anyFeatured = shown.some(({ term }) => term.months === featured);
    const payOnce = shown.every(({ term }) => !term.renews);
    products.push({
      productId: product.productId,
      name: i18n.pick(product.name, product.nameTranslations),
      description: product.description ? i18n.pick(product.description, product.descriptionTranslations) : null,
      payOnce,
      hasChoice,
      terms: shown.map(({ term, price }) => {
        const was = strikePrice(price);
        return {
          termId: term.termId,
          duration: i18n.months(term.months),
          featured: term.months === featured,
          price: i18n.money(price.price, currency),
          was: was === null ? null : i18n.money(was, currency),
          monthly: term.months > 1 ? i18n.money(price.monthlyPrice, currency) : null,
          promotion: price.promotionLabel ? i18n.pick(price.promotionLabel, price.promotionLabelTranslations) : null,
          after: term.renews ? afterOf(term, price, i18n) : payOnce ? null : i18n.t('checkout.one_payment'),
          strong: term.months === featured || !anyFeatured,
        };
      }),
    });
  }
  return products;
}

/**
 * The terms for the customer's word: the ones that renew, with a length that is only bought once beside them, as it is
 * sold all the same; or the ones that are bought once alone.
 */
function chosenOf(priced: readonly Priced[], autoRenew: boolean): readonly Priced[] {
  if (!autoRenew) return priced.filter(({ term }) => !term.renews);
  const renewing = new Set(priced.filter(({ term }) => term.renews).map(({ term }) => term.months));
  return priced.filter(({ term }) => term.renews || !renewing.has(term.months));
}

/** What a customer is charged after the first payment, until they cancel. */
function afterOf(term: Term, price: TermPrice, i18n: Pick<I18n, 'money' | 'months' | 'number' | 't'>): string {
  const { rate, offered } = renewalTerms(price, term.months, i18n);
  if (offered === null) return i18n.t('plans.renews', { rate });
  return offered === 1 ? i18n.t('plans.then', { rate }) : i18n.t('plans.then_after', { count: i18n.number(offered), rate });
}
