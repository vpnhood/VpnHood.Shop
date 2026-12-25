import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { SupportStore } from '../../core/support/support-store';

/**
 * The shop's own support address, a page or a mail address: the main way where the shop takes no messages here, else for who would
 * rather write there, or can't sign in. Nothing where the shop named none.
 */
@Component({
  selector: 'shop-support-elsewhere',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (support.address(); as address) {
      <a [class]="'button button--' + look()" [href]="address" target="_blank" rel="noopener noreferrer">
        {{ (look() === 'primary' ? 'support.contact' : 'support.elsewhere') | t: { shop: shop.shop()?.name ?? '' } }}
      </a>
    }
  `,
})
export class SupportElsewhere {
  readonly look = input<'primary' | 'quiet'>('quiet');
  protected readonly shop = inject(ShopStore);
  protected readonly support = inject(SupportStore);
}
