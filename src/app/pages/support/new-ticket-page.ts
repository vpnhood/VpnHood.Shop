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

/** A new ticket: one box for the message, and the order it is about where the customer came from one. */
@Component({
  selector: 'shop-new-ticket-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Status, Composer, SupportElsewhere],
  host: { class: 'view' },
  templateUrl: './new-ticket-page.html',
})
export class NewTicketPage {
  /** The order it is about, from the address (`?order=`). */
  readonly order = input<string>();

  private readonly api = inject(ShopApi);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  protected readonly auth = inject(AuthService);
  protected readonly shop = inject(ShopStore);
  protected readonly support = inject(SupportStore);

  /** The order as the shop knows it: one that is not this customer's is left out. */
  private readonly about = signal<Order | null>(null);
  private asking: Promise<Order | null> = Promise.resolve(null);

  protected readonly aboutText = computed(() => {
    const order = this.about();
    if (!order) return null;
    const product = orderProductName(order, this.shop.shop(), (text, translations) => this.i18n.pick(text, translations));
    return `${product} · ${this.i18n.months(order.months)} · ${this.i18n.date(order.createdTime, 'medium')}`;
  });

  constructor() {
    effect(() => {
      const [orderId, customer] = [this.order(), this.auth.customer()];
      untracked(() => {
        this.about.set(null);
        this.asking = orderId && customer ? this.api.orderById(orderId).catch(() => null) : Promise.resolve(null);
        const asked = this.asking;
        void asked.then((order) => {
          if (asked === this.asking) this.about.set(order);
        });
      });
    });
  }

  protected readonly send = async (message: TicketMessageRequest): Promise<void> => {
    const order = await this.asking;
    const { ticket } = await this.api.openTicket(order ? { ...message, aboutId: order.orderId } : message);
    // in place of this page: Back from the ticket leads to where the customer came from, not to an empty box
    void this.router.navigate(['/support', ticket.ticketNumber], { replaceUrl: true, state: { isSent: true } });
  };

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }
}
