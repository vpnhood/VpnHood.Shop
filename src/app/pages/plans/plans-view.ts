import { Product, Shop, Term, TermPrice } from '../../core/api/models';
import { strikePrice } from '../../core/format/format';
import { renewalTerms } from '../../core/format/renewal';
import { I18n } from '../../core/i18n/i18n';

/** A term as its card shows it: every text ready, in the page's language and the chosen currency. */
export interface TermView {
  readonly termId: string;
  /** The term's own length, in months. */
  readonly months: number;
  /** "12 months" */
  readonly duration: string;
  readonly featured: boolean;
  readonly price: string;
  /** The price struck through beside it; null when the price is no reduction. */
  readonly was: string | null;
  /** The price a month, for a term longer than one. */
  readonly monthly: string | null;
  /**
   * What the card leads with in a shop whose prices lead with the price a month. Null where the API does not say how many
   * months the price is for: the card then leads with what is paid, as ever.
   */
  readonly lead: LeadView | null;
  /** The promotion's own words. */
  readonly promotion: string | null;
  /** "Save 30%": how much less it costs a month than the product's shortest length; null where it costs no less. */
  readonly saving: string | null;
  /**
   * No other length of the product costs less a month, neither today nor by the list's prices: "Best value" is true of
   * it, also once an offer is over.
   */
  readonly cheapest: boolean;
  /** What each term costs once an offer is over; null where the price stays, or nothing renews. */
  readonly after: string | null;
  /** Whether its button is the filled one: the featured term's, or every term's where none is featured. */
  readonly strong: boolean;
}

/** A price a month that leads a card, with what is paid for it. */
export interface LeadView {
  readonly monthly: string;
  /** "You pay $33.60 for 15 months"; null for a price that is for one month, which says both. */
  readonly paid: string | null;
}

export interface ProductView {
  readonly productId: string;
  readonly name: string;
  readonly description: string | null;
  readonly terms: readonly TermView[];
  /** The length that the savings of the others are held against, "1 month"; null where none saves. */
  readonly savingAgainst: string | null;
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
  /** The length that the lead is the price of: "1 month"; under a price a month, what is paid and for how long. */
  readonly detail: string;
  /** The promotion's own words, where that length has one. */
  readonly promotion: string | null;
  /** What that length costs once an offer is over; null where the price stays, or nothing renews. */
  readonly after: string | null;
  /** Its codes never renew by themselves. */
  readonly payOnce: boolean;
}

/** A length that a switch of lengths offers. */
export interface PeriodView {
  readonly months: number;
  /** "12 months" */
  readonly duration: string;
}

/** The lengths of a switch of lengths, the shortest first, and the one that shows before a visitor chose. */
export interface PeriodsView {
  readonly periods: readonly PeriodView[];
  readonly first: number;
}

/** A product at one length: its card under a switch of lengths. */
export interface PeriodCardView {
  readonly productId: string;
  readonly name: string;
  readonly description: string | null;
  readonly term: TermView;
  /** The length that its saving is held against, where the cards differ in it; null where the page says it once for all. */
  readonly savingAgainst: string | null;
  /** Its codes never renew by themselves. */
  readonly payOnce: boolean;
}

export interface PeriodCardsView {
  readonly cards: readonly PeriodCardView[];
  /** The one length that every saving shown is held against, said once under the cards; null where none saves, or they differ. */
  readonly savingAgainst: string | null;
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
    // The least that a length costs a month, today and by the list: "Best value" is held to both, as a saving is. Where a
    // price does not say its months, what a month costs is not known, and no length is called the cheapest.
    const rates = priced.map(monthlyOf);
    const least = rates.includes(null) ? null : Math.min(...rates.filter((rate) => rate !== null));
    const leastByList = Math.min(...priced.map(listMonthlyOf));
    const terms = priced.map((sold): TermView => {
      const { term, price } = sold;
      const was = strikePrice(price);
      return {
        termId: term.termId,
        months: term.months,
        duration: i18n.months(term.months),
        featured: term.isFeatured,
        price: i18n.money(price.price, currency),
        was: was === null ? null : i18n.money(was, currency),
        monthly: term.months > 1 ? i18n.money(price.monthlyPrice, currency) : null,
        lead: leadOf(price, currency, i18n),
        promotion: price.promotionLabel ? i18n.pick(price.promotionLabel, price.promotionLabelTranslations) : null,
        saving: shortest ? savingOf(sold, shortest, i18n) : null,
        cheapest: least !== null && (monthlyOf(sold) ?? Infinity) <= least + SAME && listMonthlyOf(sold) <= leastByList + SAME,
        after: product.canAutoRenew ? afterOf(term, price, i18n) : null,
        strong: term.isFeatured || !anyFeatured,
      };
    });

    products.push({
      productId: product.productId,
      name: i18n.pick(product.name, product.nameTranslations),
      description: product.description ? i18n.pick(product.description, product.descriptionTranslations) : null,
      payOnce: !product.canAutoRenew,
      terms,
      savingAgainst: shortest && terms.some((term) => term.saving) ? i18n.months(shortest.term.months) : null,
    });
  }
  return products;
}

/** A product's term of a length; the first one, where it has two of the same. */
function termAt(product: ProductView, months: number): TermView | undefined {
  return product.terms.find((term) => term.months === months);
}

/**
 * The lengths that a switch of lengths offers for these products: those that every one of them is sold for. Null for a
 * single product, and where the products share fewer than two lengths: there is nothing to switch between then.
 *
 * The length that shows first is the one that most products feature, the shorter of two that as many do, and the
 * shortest where none is featured: a visitor first sees the least that is paid, unless the seller recommends another.
 */
export function periodsOf(products: readonly ProductView[]): PeriodsView | null {
  const [first, ...others] = products;
  if (!first || others.length === 0) return null;

  const periods = first.terms
    .filter((term, index, all) => all.findIndex((other) => other.months === term.months) === index)
    .filter((term) => others.every((product) => termAt(product, term.months)))
    .map((term): PeriodView => ({ months: term.months, duration: term.duration }))
    .sort((a, b) => a.months - b.months);
  const [shortest] = periods;
  if (!shortest || periods.length < 2) return null;

  const featuredIn = (months: number): number => products.filter((product) => termAt(product, months)?.featured).length;
  const start = periods.reduce((best, next) => (featuredIn(next.months) > featuredIn(best.months) ? next : best), shortest);
  return { periods, first: start.months };
}

/**
 * Each product at one length, as its card under a switch of lengths. A saving is held against the product's own shortest
 * length: where that is the same length for every card that shows one, it is said once; where it is not, each such card
 * says its own.
 */
export function cardsAt(products: readonly ProductView[], months: number): PeriodCardsView {
  const shown = products.flatMap((product) => {
    const term = termAt(product, months);
    return term ? [{ product, term }] : [];
  });
  const against = [...new Set(shown.filter(({ term }) => term.saving).map(({ product }) => product.savingAgainst))];
  const [common] = against;
  return {
    cards: shown.map(({ product, term }) => ({
      productId: product.productId,
      name: product.name,
      description: product.description,
      term,
      savingAgainst: against.length > 1 && term.saving ? product.savingAgainst : null,
      payOnce: product.payOnce,
    })),
    savingAgainst: against.length === 1 ? (common ?? null) : null,
  };
}

/**
 * The products as lines, for a shop with many: each with the least that one of its lengths costs, and that length. With
 * `monthly`, a shop whose prices lead with the price a month, it is the least that one of them costs a month, with the
 * months that this is over: of the lengths whose price says its months, as a price a month says nothing without them.
 * A product without a price in the currency is left out.
 */
export function rowsOf(shop: Shop, currency: string, i18n: PageFormats, monthly = false): RowView[] {
  const rows: RowView[] = [];
  for (const product of shop.products) {
    const priced = pricedTerms(product, currency);
    const [first, ...others] = priced;
    if (!first) continue;

    const single = others.length === 0;
    const [known, ...otherKnown] = monthly ? priced.filter(({ price }) => price.months !== undefined) : [];
    // the first of two that cost the same: the shorter one, as the terms come by their length
    const rate = (sold: Priced): number => monthlyOf(sold) ?? Infinity;
    const least = known
      ? otherKnown.reduce((best, next) => (rate(next) < rate(best) - SAME ? next : best), known)
      : others.reduce((best, next) => (next.price.price < best.price.price ? next : best), first);
    const months = known ? (least.price.months ?? least.term.months) : least.term.months;
    const paid = { price: i18n.money(least.price.price, currency), duration: i18n.months(months) };
    rows.push({
      productId: product.productId,
      name: i18n.pick(product.name, product.nameTranslations),
      description: product.description ? i18n.pick(product.description, product.descriptionTranslations) : null,
      termId: least.term.termId,
      single,
      lead: rowLeadOf(least, single, known !== undefined && months > 1, currency, i18n),
      // under a price a month stands what is paid, and for how long: as on a card
      detail: known && months > 1 ? i18n.t('plans.you_pay_for', paid) : i18n.months(months),
      promotion: least.price.promotionLabel ? i18n.pick(least.price.promotionLabel, least.price.promotionLabelTranslations) : null,
      after: product.canAutoRenew ? afterOf(least.term, least.price, i18n) : null,
      payOnce: !product.canAutoRenew,
    });
  }
  return rows;
}

/**
 * What a card leads with where the prices lead with the price a month: that price, and what is paid for how many months.
 * Null for a price that does not say its months: a promotion may add some, and a price a month beside the term's own
 * length would then not add up to what is paid.
 */
function leadOf(price: TermPrice, currency: string, i18n: PageFormats): LeadView | null {
  if (price.months === undefined) return null;

  const paid = { price: i18n.money(price.price, currency), duration: i18n.months(price.months) };
  return {
    monthly: i18n.money(price.monthlyPrice, currency),
    // one month costs what it costs a month: its price says both
    paid: price.months > 1 ? i18n.t('plans.you_pay_for', paid) : null,
  };
}

/**
 * How many of the shop's products are sold in another currency alone: the plans leave them out for the chosen one, and
 * say so, so that nobody takes a part of the shop for the whole.
 */
export function soldElsewhere(shop: Shop, currency: string): number {
  const isSoldIn = (product: Product): boolean => pricedTerms(product, currency).length > 0;
  return shop.products.filter((product) => !isSoldIn(product) && product.terms.some((term) => term.prices.length > 0)).length;
}

/** Where a line's prices begin: the least of its lengths, as what is paid or, `monthly`, as what that makes a month. */
function rowLeadOf(least: Priced, single: boolean, monthly: boolean, currency: string, i18n: PageFormats): string {
  if (monthly) {
    const price = i18n.money(least.price.monthlyPrice, currency);
    return i18n.t(single ? 'plans.per_month' : 'plans.from_per_month', { price });
  }

  const price = i18n.money(least.price.price, currency);
  return single ? price : i18n.t('plans.from', { price });
}

/**
 * How much less a length costs a month than the product's shortest one: by the list's prices and by today's, the smaller
 * of the two, in whole per cent and never rounded up. So an offer on either length leaves no saving standing that is not
 * there without it, and none that is gone with it. Null where the length saves nothing, and where a price does not say
 * the months that it is for.
 */
function savingOf(longer: Priced, shortest: Priced, i18n: PageFormats): string | null {
  if (longer.term.months <= shortest.term.months) return null;

  // what a month costs today is known of both, or nothing is said: a guess could turn a loss into a saving
  const [today, against] = [monthlyOf(longer), monthlyOf(shortest)];
  if (today === null || against === null) return null;

  const byList = shareLess(listMonthlyOf(longer), listMonthlyOf(shortest));
  const byToday = shareLess(today, against);
  // a hair's breadth is added before the fraction is cut: 10% must not come out of the division as 9.999…
  const percent = Math.floor(Math.min(byList, byToday) * 100 + 1e-9);
  return percent >= 1 ? i18n.t('plans.save', { percent: i18n.percent(percent) }) : null;
}

/**
 * What a length costs a month, as exactly as the page knows it: what is paid, over the months that this is for. The API's
 * own price a month is rounded to the currency's coin, which is right for showing and would make 9.99% less into 10%.
 * Null for a price that does not say its months: a promotion may add some, and what the term's own length gives would
 * then be more than a month really costs, against which another length would seem to save.
 */
function monthlyOf({ price }: Priced): number | null {
  return price.months === undefined ? null : price.price / price.months;
}

/** Two amounts that differ by less are the same amount: 3.30 over 3 months is no less a month than 1.10. */
const SAME = 1e-9;

/** What a length costs a month by the list's price, which no offer changes and no month is added to. */
function listMonthlyOf({ term, price }: Priced): number {
  return price.listPrice / term.months;
}

/** How much less a price is than the one it is held against, as a share of that one; nothing where that one is nothing. */
function shareLess(price: number, reference: number): number {
  return reference > 0 ? (reference - price) / reference : 0;
}

/** What each term costs once an offer is over. */
function afterOf(term: Term, price: TermPrice, i18n: Pick<I18n, 'money' | 'months' | 'number' | 't'>): string | null {
  const { rate, offered } = renewalTerms(price, term.months, i18n);
  if (offered === null) return null;
  return offered === 1 ? i18n.t('plans.then', { rate }) : i18n.t('plans.then_after', { count: i18n.number(offered), rate });
}
