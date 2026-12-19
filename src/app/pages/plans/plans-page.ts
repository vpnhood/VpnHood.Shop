import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { plansOf } from './plans-view';

/** The shop's first page: its products, each with its terms as cards. */
@Component({
  selector: 'shop-plans-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon],
  host: { class: 'view' },
  templateUrl: './plans-page.html',
})
export class PlansPage {
  protected readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);

  protected readonly products = computed(() => {
    const shop = this.shop.shop();
    const currency = this.shop.currency();
    return shop && currency ? plansOf(shop, currency, this.i18n) : [];
  });

  /** One product is the common case: the page is then that product's own, under its name. */
  protected readonly only = computed(() => {
    const products = this.products();
    return products.length === 1 ? (products[0] ?? null) : null;
  });

  /** No plan of the shop renews: said once, under them all. */
  protected readonly allPayOnce = computed(() => this.products().length > 0 && this.products().every((product) => product.payOnce));

  /**
   * The cards that stand in while the shop loads: as many as the first product had at the last visit. A first term
   * is most often one month, which has no price a month; a promotion is most often on the longest term.
   */
  protected readonly skeletonCards = Array.from({ length: this.shop.shape.terms }, (_, index) => ({
    monthly: index > 0,
    promotion: this.shop.shape.promotion && index === this.shop.shape.terms - 1,
  }));

  protected chooseCurrency(event: Event): void {
    this.shop.chooseCurrency((event.target as HTMLInputElement | HTMLSelectElement).value);
  }
}
