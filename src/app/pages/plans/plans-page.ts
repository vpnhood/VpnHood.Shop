import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { plansOf } from './plans-view';

/**
 * The shop's first page: its products, each with its terms as cards. From a code's own page it is where more time for
 * that code is chosen: `?renew=` names the order the code came with, and `?product=` what it was.
 */
@Component({
  selector: 'shop-plans-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon],
  host: { class: 'view' },
  templateUrl: './plans-page.html',
})
export class PlansPage {
  readonly renew = input<string>();
  readonly product = input<string>();

  protected readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);

  protected readonly products = computed(() => {
    const shop = this.shop.shop();
    const currency = this.shop.currency();
    const productId = this.renew() ? this.product() : undefined;
    return shop && currency ? plansOf(shop, currency, this.i18n, { autoRenew: this.shop.autoRenew(), productId }) : [];
  });

  /** What the checkout is told with the term: the code it is for, if one runs on. */
  protected readonly checkoutParams = computed(() => {
    const renew = this.renew();
    return renew ? { renew } : {};
  });

  /** A product is sold in both kinds: the customer says whether their code renews. */
  protected readonly hasChoice = computed(() => this.products().some((product) => product.hasChoice));

  /** One product is the common case: the page is then that product's own, under its name. */
  protected readonly only = computed(() => {
    const products = this.products();
    return products.length === 1 ? (products[0] ?? null) : null;
  });

  /** No plan of the shop renews: said once, under them all. */
  protected readonly allPayOnce = computed(() => this.products().length > 0 && this.products().every((product) => product.payOnce));

  /** Some plan shown renews: what that means is said once, under them all. */
  protected readonly anyRenews = computed(() => this.products().some((product) => !product.payOnce));

  /**
   * The cards that stand in while the shop loads: as many as the first product had at the last visit. A first term
   * is most often one month, which has no price a month; a promotion is most often on the longest term.
   */
  protected readonly skeletonCards = Array.from({ length: this.shop.shape.terms }, (_, index) => ({
    monthly: index > 0,
    promotion: this.shop.shape.promotion && index === this.shop.shape.terms - 1,
  }));

  protected chooseRenewal(event: Event): void {
    this.shop.autoRenew.set((event.target as HTMLInputElement).checked);
  }

  protected chooseCurrency(event: Event): void {
    this.shop.chooseCurrency((event.target as HTMLInputElement | HTMLSelectElement).value);
  }
}
