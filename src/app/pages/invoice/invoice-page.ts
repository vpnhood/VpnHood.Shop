import { ChangeDetectionStrategy, Component, DOCUMENT, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order } from '../../core/api/models';
import { readProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { orderProductName } from '../../core/order/order-texts';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly order: Order }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'sign-in' };

/**
 * An invoice, to read, print or save as a PDF: a paid order, with who bought and who sold as they were when it was
 * paid. The page's bar, its footer and the buttons are left out of the print (pages.css).
 */
@Component({
  selector: 'shop-invoice-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status],
  host: { class: 'view' },
  templateUrl: './invoice-page.html',
})
export class InvoicePage {
  /** An invoice is its order's: the address names the order. */
  readonly orderId = input.required<string>();

  private readonly api = inject(ShopApi);
  private readonly auth = inject(AuthService);
  private readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);

  protected readonly state = signal<State>({ kind: 'loading' });

  /** The invoice as the page writes it; null for an order that has none: not paid yet, or one that cost nothing. */
  protected readonly invoice = computed(() => {
    const state = this.state();
    const order = state.kind === 'ready' ? state.order : null;
    const invoice = order?.invoice;
    if (!order || !invoice) return null;
    return {
      title: this.i18n.t('invoice.title', { number: invoice.number }),
      date: this.i18n.date(invoice.issuedTime),
      paidOn: this.i18n.t('invoice.paid_on', { date: this.i18n.date(order.paidTime ?? order.createdTime) }),
      sellerName: invoice.sellerName,
      sellerDetails: invoice.sellerDetails,
      customerName: invoice.customerName,
      customerEmail: invoice.customerEmail,
      orderId: order.orderId,
      product: orderProductName(order, this.shop.shop(), (text, translations) => this.i18n.pick(text, translations)),
      duration: this.i18n.months(order.months),
      isRenewal: order.renewedOrderId !== null,
      price: this.i18n.money(order.price, order.currency),
    };
  });

  constructor() {
    // another order's invoice is read anew
    effect(() => {
      const orderId = this.orderId();
      untracked(() => void this.load(orderId));
    });
  }

  protected async load(orderId = this.orderId()): Promise<void> {
    this.state.set({ kind: 'loading' });
    try {
      const order = await this.api.orderById(orderId);
      if (orderId === this.orderId()) this.state.set({ kind: 'ready', order });
    } catch (error) {
      if (orderId !== this.orderId()) return;
      if (error instanceof SignInNeeded) this.state.set({ kind: 'sign-in' });
      else this.state.set(readProblem(error).code === 'order-not-found' ? { kind: 'not-found' } : { kind: 'failed' });
    }
  }

  protected print(): void {
    this.document.defaultView?.print();
  }

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }
}
