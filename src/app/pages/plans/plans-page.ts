import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DesignStore } from '../../core/design/design-store';
import { I18n, WordKey } from '../../core/i18n/i18n';
import { firstText } from '../../core/util/first-text';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { TermView, plansOf, rowsOf, soldElsewhere } from './plans-view';

/** What a promotion code looks like: 3 to 40 letters and digits, with single hyphens between them. */
const CODE = /^[A-Za-z0-9][A-Za-z0-9-]{1,38}[A-Za-z0-9]$/;

/**
 * The shop's first page: its products, laid out as the shop's design has it. Cards show each product with its terms; rows
 * show a product a line, for a shop with many, and a line leads to the product's own page (`/products/<id>`), which is
 * this page for that product alone. From a code's own page it is where more time for that code is chosen: `?renew=`
 * names the order the code came with, and `?product=` what it was. A promotion code in the address (`?promo=`), as in a
 * link that a seller hands out, goes with the visitor to the checkout.
 */
@Component({
  selector: 'shop-plans-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status],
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

  /**
   * How the page lays the products out. One product's terms are cards, whatever the shop's design says of a list: on
   * that product's own page, and in a shop that has one product alone. A shop that is not known yet is drawn as the
   * design has it.
   */
  protected readonly layout = computed(() => {
    const isList = !this.product() && (this.shop.shop()?.products.length ?? 2) > 1;
    return isList ? this.designs.design().choice('plans.layout') : 'cards';
  });

  /** Whether a length leads with its price a month, and what is paid stands under it: the shop's design says. */
  protected readonly monthlyFirst = computed(() => this.designs.design().choice('plans.price') === 'monthly');

  /** "{price} a month" around its price, which the page sets large. */
  protected readonly monthlyWords = computed(() => this.i18n.around('plans.per_month', 'price'));

  /** Whether a longer length says what it saves against the shortest one. */
  protected readonly showsSaving = computed(() => this.designs.design().choice('plans.saving') === 'percent');

  protected readonly products = computed(() => {
    const shop = this.shop.shop();
    const currency = this.shop.currency();
    return shop && currency && this.layout() === 'cards' ? plansOf(shop, currency, this.i18n, this.product()) : [];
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
  protected readonly isEmpty = computed(() => this.products().length === 0 && this.rows().length === 0);

  /** Of each product the page shows, whether its codes never renew by themselves. */
  private readonly payOnce = computed(() => (this.layout() === 'rows' ? this.rows() : this.products()).map((shown) => shown.payOnce));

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
}
