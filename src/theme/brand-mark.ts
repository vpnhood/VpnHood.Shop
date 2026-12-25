import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, linkedSignal } from '@angular/core';
import { iconAddress, initialOf } from '../app/core/brand/brand';
import { Look } from '../app/core/design/look';
import { ShopStore } from '../app/core/shop/shop-store';

/**
 * The brand's mark: the shop's icon (`iconUrl` in the API's answer, and `darkIconUrl` where the page shows dark and the shop
 * has one), else the first letter of its name on its colour.
 * To use a logo of your own instead, replace the template with your picture, `<img src="logo.svg" alt="" />`, with the
 * file in `public/`.
 */
@Component({
  selector: 'shop-brand-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'brand-mark',
    'aria-hidden': 'true',
    '[class.brand-mark--letter]': '!loading() && !iconUrl()',
    '[class.skeleton]': 'loading()',
  },
  template: `
    @if (shownUrl(); as url) {
      <img
        class="brand-mark__image"
        [src]="url"
        alt=""
        width="32"
        height="32"
        decoding="async"
        referrerpolicy="no-referrer"
        (error)="broken.set(true)"
      />
    } @else {
      {{ initial() }}
    }
  `,
})
export class BrandMark {
  private readonly shop = inject(ShopStore);
  private readonly look = inject(Look);
  private readonly document = inject(DOCUMENT);

  /** An icon that did not load gives way to the letter; another icon gets its own try. */
  protected readonly broken = linkedSignal({ source: () => this.shop.shop()?.iconUrl, computation: () => false });
  protected readonly loading = computed(() => this.shop.shop() === null);
  protected readonly darkIconUrl = computed(() => iconAddress(this.document, this.shop.shop()?.darkIconUrl, true));
  /** A shop that gave an icon for dark pages alone shows it on every page. */
  protected readonly iconUrl = computed(() =>
    this.broken() ? null : (iconAddress(this.document, this.shop.shop()?.iconUrl, true) ?? this.darkIconUrl()),
  );
  /** The icon for the look that shows: a page is dark by its visitor's system, or because the shop is always dark. */
  protected readonly shownUrl = computed(() => (this.iconUrl() && this.look.isDark() ? this.darkIconUrl() : null) ?? this.iconUrl());
  protected readonly initial = computed(() => initialOf(this.shop.shop()?.name));
}
