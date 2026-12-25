import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DesignStore } from '../../core/design/design-store';
import { I18n, WordKey } from '../../core/i18n/i18n';
import { firstText } from '../../core/util/first-text';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { PlansChoice } from './plans-choice';
import { TermView, cardsAt, periodsOf, plansOf, rowsOf, soldElsewhere } from './plans-view';

/** What a promotion code looks like: 3 to 40 letters and digits, with single hyphens between them. */
const CODE = /^[A-Za-z0-9][A-Za-z0-9-]{1,38}[A-Za-z0-9]$/;

/** A shop with more products than this is a long list: where its design leaves the layout to its size, it is no row of cards. */
const FEW_PRODUCTS = 3;

/**
 * The shop's first page: its products, laid out as the shop's design has it. Cards show each product with its terms; rows
 * show a product a line, for a shop with many, and a line leads to the product's own page (`/products/<id>`), which is
 * this page for that product alone; a switch of lengths shows each product at one length, which the visitor chooses
 * over them all. From a code's own page it is where more time for that code is chosen: `?renew=`
 * names the order the code came with, and `?product=` what it was. A promotion code in the address (`?promo=`), as in a
 * link that a seller hands out, goes with the visitor to the checkout.
 */
@Component({
  selector: 'shop-plans-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, TranslatePipe, Icon, Status],
  host: { class: 'view' },
  templateUrl: './plans-page.html',
})
export class PlansPage {
  readonly renew = input(undefined, { transform: firstText });
  /** The one product the page is for: of a product's own address, or of the code that is renewed. */
  readonly product = input(undefined, { transform: firstText });
  /** A promotion code that the visitor came with. */
  readonly promo = input(undefined, { transform: firstText });

  protected readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);
  private readonly designs = inject(DesignStore);
  private readonly choice = inject(PlansChoice);

  /** Every product that the page is for, with its lengths in the chosen currency. */
  private readonly plans = computed(() => {
    const shop = this.shop.shop();
    const currency = this.shop.currency();
    return shop && currency ? plansOf(shop, currency, this.i18n, this.product()) : [];
  });

  /** The lengths that a switch could offer in the chosen currency; null where the products share fewer than two. */
  private readonly sharedPeriods = computed(() => periodsOf(this.plans()));

  /**
   * How the page lays the products out. One product's terms are cards, whatever the shop's design says of a list: on
   * that product's own page, and in a shop that has one product alone. A shop that is not known yet is drawn as the
   * design has it, and as cards where the design leaves it to the shop.
   *
   * A switch of lengths needs two lengths that every product is sold for. Where there are none, and where the design
   * leaves the layout to the shop's size, a shop of a few products shows cards and a longer one rows: by the whole
   * catalogue, never by what a currency leaves of it, so the page keeps its shape from one currency to the next.
   */
  protected readonly layout = computed((): 'cards' | 'rows' | 'switch' => {
    const count = this.shop.shop()?.products.length;
    if (this.product() || (count ?? 2) <= 1) return 'cards';

    const chosen = this.designs.design().choice('plans.layout');
    if (chosen === 'rows') return 'rows';
    if (chosen !== 'switch' && chosen !== 'auto') return 'cards';

    const isLong = (count ?? 0) > FEW_PRODUCTS;
    if (chosen === 'auto' && !isLong) return 'cards';
    return this.sharedPeriods() ? 'switch' : isLong ? 'rows' : 'cards';
  });

  /** Whether a length leads with its price a month, and what is paid stands under it: the shop's design says. */
  protected readonly monthlyFirst = computed(() => this.designs.design().choice('plans.price') === 'monthly');

  /** "{price} a month" around its price, which the page sets large. */
  protected readonly monthlyWords = computed(() => this.i18n.around('plans.per_month', 'price'));

  /** Whether a longer length says what it saves against the shortest one. */
  protected readonly showsSaving = computed(() => this.designs.design().choice('plans.saving') === 'percent');

  protected readonly products = computed(() => (this.layout() === 'cards' ? this.plans() : []));

  /**
   * Whether a shop that is not known yet is drawn with the switch's place: its design asks for one. Most such shops get
   * it, and their cards then stand where they stood while the shop loaded.
   */
  protected readonly awaitsSwitch = computed(() => !this.product() && this.designs.design().choice('plans.layout') === 'switch');

  /** The lengths of the switch, where the page shows one. */
  protected readonly periods = computed(() => (this.layout() === 'switch' ? this.sharedPeriods() : null));

  /** The length that the switch shows: the visitor's own choice where the switch has it, else the one it starts with. */
  protected readonly shownPeriod = computed(() => {
    const periods = this.periods();
    if (!periods) return null;

    const chosen = this.choice.period();
    return periods.periods.some((period) => period.months === chosen) ? chosen : periods.first;
  });

  /** Each product at the length that the switch shows. */
  protected readonly cards = computed(() => {
    const months = this.shownPeriod();
    return months === null ? null : cardsAt(this.plans(), months);
  });

  protected readonly rows = computed(() => {
    const shop = this.shop.shop();
    const currency = this.shop.currency();
    return shop && currency && this.layout() === 'rows' ? rowsOf(shop, currency, this.i18n, this.monthlyFirst()) : [];
  });

  /** A product's own address whose product the shop doesn't sell: an old link, or a mistyped one. */
  protected readonly missing = computed(() => {
    const shop = this.shop.shop();
    const productId = this.product();
    return !!shop && !!productId && !this.renew() && !shop.products.some((product) => product.productId === productId);
  });

  /** Whether this is one product's own page, which leads back to all of them. */
  protected readonly ownPage = computed(() => !!this.product() && !this.renew());

  /**
   * The promotion code that the visitor came with, where it looks like one. What a link carries is anybody's words, and
   * they are said on the shop's first page: nothing but a code's own letters is taken, so no stranger writes there.
   */
  private readonly code = computed(() => {
    const code = this.promo()?.trim() ?? '';
    return CODE.test(code) && !code.includes('--') ? code : null;
  });

  /** Said over the plans to a visitor who came with a promotion code: the plans show the prices without it. */
  protected readonly promoNote = computed(() => {
    const code = this.code();
    return code ? this.i18n.t('plans.promo_note', { code: this.i18n.ltr(code) }) : null;
  });

  /** What another page of the plans is told: the promotion code, which goes along to the checkout. */
  protected readonly plansParams = computed(() => {
    const promo = this.code();
    return promo ? { promo } : {};
  });

  /** What the checkout is told with the term: the code it is for, if one runs on, and the promotion code. */
  protected readonly checkoutParams = computed(() => {
    const renew = this.renew();
    return renew ? { renew, ...this.plansParams() } : this.plansParams();
  });

  /** One product is the common case: the page is then that product's own, under its name. */
  protected readonly only = computed(() => {
    const products = this.products();
    return products.length === 1 ? (products[0] ?? null) : null;
  });

  /**
   * Said under the list where it leaves products out because they are sold in another currency alone: how many. Not on
   * a product's own page, which says of itself where it is not sold.
   */
  protected readonly elsewhereNote = computed(() => {
    const shop = this.shop.shop();
    const currency = this.shop.currency();
    const count = shop && currency && !this.product() ? soldElsewhere(shop, currency) : 0;
    return count > 0 ? this.i18n.t('plans.other_currency', { count: this.i18n.number(count) }) : null;
  });

  /** Nothing the page shows is there to buy: in this currency, or at all. */
  protected readonly isEmpty = computed(() => this.products().length === 0 && this.rows().length === 0 && !this.cards()?.cards.length);

  /** Of each product the page shows, whether its codes never renew by themselves. */
  private readonly payOnce = computed(() => {
    const shown = this.layout() === 'rows' ? this.rows() : (this.cards()?.cards ?? this.products());
    return shown.map((product) => product.payOnce);
  });

  /** Nothing shown renews by itself: said once, under it all. */
  protected readonly allPayOnce = computed(() => this.payOnce().length > 0 && this.payOnce().every((payOnce) => payOnce));

  /** Something shown can renew by itself: where that is chosen is said once, under it all. */
  protected readonly canAnyRenew = computed(() => this.payOnce().some((payOnce) => !payOnce));

  /**
   * The cards that stand in while the shop loads: as many as the first product had at the last visit. A first term
   * is most often one month, which has no price a month; a promotion is most often on the longest term.
   */
  protected readonly skeletonCards = Array.from({ length: this.shop.shape.terms }, (_, index) => ({
    monthly: index > 0,
    promotion: this.shop.shape.promotion && index === this.shop.shape.terms - 1,
  }));

  /** The lines that stand in while a shop with rows loads. */
  protected readonly skeletonRows = [0, 1, 2, 3];

  /**
   * The words on a featured term, as the shop's design has them; null for a design that wants none. "Best value" stands
   * only where it is true, on a length that no other of its product costs less a month than: another one is recommended.
   */
  protected badgeOf(term: TermView): WordKey | null {
    switch (this.designs.design().choice('plans.badge')) {
      case 'none':
        return null;
      case 'recommended':
        return 'plans.recommended';
      default:
        return term.cheapest ? 'plans.best_value' : 'plans.recommended';
    }
  }

  protected chooseCurrency(event: Event): void {
    this.shop.chooseCurrency((event.target as HTMLInputElement | HTMLSelectElement).value);
  }

  protected choosePeriod(event: Event): void {
    this.choice.period.set(Number((event.target as HTMLInputElement | HTMLSelectElement).value));
  }
}
