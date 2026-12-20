import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { orderProductName } from '../../core/order/order-texts';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';

/** How many invoices one question asks for; the API gives 50 at most. */
const PAGE_SIZE = 20;

/** Invoices: every order the customer paid, a code's later terms too, the newest first, each opening its invoice. */
@Component({
  selector: 'shop-invoices-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status],
  host: { class: 'view' },
  templateUrl: './invoices-page.html',
})
export class InvoicesPage {
  private readonly api = inject(ShopApi);
  private readonly auth = inject(AuthService);
  private readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);

  protected readonly state = signal<'loading' | 'ready' | 'failed' | 'sign-in'>('loading');
  private readonly orders = signal<readonly Order[]>([]);
  /** The last answer was a full one: older invoices may follow. */
  protected readonly mayHaveMore = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly moreFailed = signal(false);

  protected readonly rows = computed(() =>
    this.orders().map((order) => ({
      orderId: order.orderId,
      title: this.i18n.t('invoices.row', { number: order.invoice?.number ?? '' }),
      product: orderProductName(order, this.shop.shop(), (text, translations) => this.i18n.pick(text, translations)),
      duration: this.i18n.months(order.months),
      date: this.i18n.date(order.paidTime ?? order.createdTime, 'medium'),
      price: this.i18n.money(order.price, order.currency),
    })),
  );

  protected readonly skeletonRows = [1, 2, 3];

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const orders = await this.api.invoices(PAGE_SIZE);
      this.orders.set(orders);
      this.mayHaveMore.set(orders.length >= PAGE_SIZE);
      this.state.set('ready');
    } catch (error) {
      this.state.set(error instanceof SignInNeeded ? 'sign-in' : 'failed');
    }
  }

  /** The next page is the invoices before the last one of this page. */
  protected async more(): Promise<void> {
    const last = this.orders().at(-1);
    if (!last || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.moreFailed.set(false);
    try {
      const older = await this.api.invoices(PAGE_SIZE, last.orderId);
      this.orders.update((orders) => [...orders, ...older]);
      this.mayHaveMore.set(older.length >= PAGE_SIZE);
    } catch (error) {
      if (!(error instanceof SignInNeeded)) this.moreFailed.set(true);
    }
    this.loadingMore.set(false);
  }

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }
}
