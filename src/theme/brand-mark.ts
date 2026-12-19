import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, linkedSignal } from '@angular/core';
import { initialOf } from '../app/core/brand/brand';
import { safeUrl } from '../app/core/security/safe-url';
import { ShopStore } from '../app/core/shop/shop-store';

/**
 * The brand's mark: the shop's icon (`iconUrl` in the API's answer), else the first letter of its name on its colour.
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
    @if (iconUrl(); as url) {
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
  private readonly document = inject(DOCUMENT);

  /** An icon that did not load gives way to the letter; another icon gets its own try. */
  protected readonly broken = linkedSignal({ source: () => this.shop.shop()?.iconUrl, computation: () => false });
  protected readonly loading = computed(() => this.shop.shop() === null);
  protected readonly iconUrl = computed(() => (this.broken() ? null : safeUrl(this.shop.shop()?.iconUrl, this.document.baseURI)));
  protected readonly initial = computed(() => initialOf(this.shop.shop()?.name));
}
