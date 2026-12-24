import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandMark } from '../../../theme/brand-mark';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { DeviceIcon } from '../../ui/device-icon';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { CommandCard } from './command-card';
import { devicesOf } from './download-view';
import { visitorDevice } from './visitor-device';

/**
 * Where people get the shop's app: a card for each device it is there for, the visitor's own first. A store's page, a
 * file with the steps to install it, or a command to copy.
 */
@Component({
  selector: 'shop-download-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, BrandMark, CommandCard, DeviceIcon, Icon, Status],
  host: { class: 'view' },
  templateUrl: './download-page.html',
})
export class DownloadPage {
  protected readonly shop = inject(ShopStore);
  protected readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);
  private readonly visitors = visitorDevice(navigator);

  protected readonly app = computed(() => this.shop.shop()?.app ?? null);

  protected readonly devices = computed(() => {
    const app = this.app();
    return app ? devicesOf(app, this.visitors, this.i18n, this.document.baseURI) : [];
  });

  /** Whether the shop has something to buy for the app. */
  protected readonly hasPlans = computed(() => (this.shop.shop()?.products.length ?? 0) > 0);
}
