import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Order, TicketMessageRequest } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService } from '../../core/auth/auth';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { orderProductName } from '../../core/order/order-texts';
import { ShopStore } from '../../core/shop/shop-store';
import { SupportStore } from '../../core/support/support-store';
import { Status } from '../../ui/status';
import { Composer } from './composer';
import { SupportElsewhere } from './support-elsewhere';

/** How many of the customer's orders they choose among: the last ones, as people ask about what they bought lately. */
const ORDER_COUNT = 20;

/** A new ticket: which order it is about, so that nobody types a code to say which, and one box for the message. */
@Component({
  selector: 'shop-new-ticket-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Status, Composer, SupportElsewhere],
  host: { class: 'view' },
  templateUrl: './new-ticket-page.html',
})
export class NewTicketPage {
  /** The order the customer came from (`?order=`), which is chosen until they choose another. */
  readonly order = input<string>();

  private readonly api = inject(ShopApi);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly shop = inject(ShopStore);
  protected readonly support = inject(SupportStore);

  private readonly orders = signal<readonly Order[]>([]);
  private asking: Promise<void> = Promise.resolve();

  /** The order that is chosen; empty for something else. */
  protected readonly aboutId = signal('');
  protected readonly choices = computed(() =>
    this.orders().map((order) => {
      const product = orderProductName(order, this.shop.shop(), (text, translations) => this.i18n.pick(text, translations));
      const text = `${product} · ${this.i18n.months(order.months)} · ${this.i18n.date(order.createdTime, 'medium')}`;
      return { orderId: order.orderId, text };
    }),
  );

  constructor() {
    effect(() => {
      const [orderId, customer] = [this.order(), this.auth.customer()];
      untracked(() => {
        this.orders.set([]);
        this.aboutId.set('');
        this.asking = customer ? this.readOrders(customer.customerId, orderId ?? '') : Promise.resolve();
      });
    });
  }

  protected choose(event: Event): void {
    this.aboutId.set((event.target as HTMLSelectElement).value);
  }

  protected readonly send = async (message: TicketMessageRequest): Promise<void> => {
    await this.asking;
    const aboutId = this.aboutId();
    const { ticket } = await this.api.openTicket(aboutId ? { ...message, aboutId } : message, this.i18n.language().code);
    // in place of this page: Back from the ticket leads to where the customer came from, not to an empty box
    void this.router.navigate(['/support', ticket.ticketNumber], { replaceUrl: true, state: { isSent: true } });
  };

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }

  /** The page stands without them: an order that is not this customer's, or orders that can't be read, are left out. */
  private async readOrders(customerId: string, orderId: string): Promise<void> {
    const [latest, own] = await Promise.all([
      this.api.orders(ORDER_COUNT).catch((): Order[] => []),
      orderId ? this.api.orderById(orderId).catch(() => null) : null,
    ]);
    if (customerId !== this.auth.customer()?.customerId || orderId !== (this.order() ?? '')) return;
    this.orders.set(own && !latest.some((order) => order.orderId === own.orderId) ? [own, ...latest] : latest);
    this.aboutId.set(own?.orderId ?? '');
  }
}
