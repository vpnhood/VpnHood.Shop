import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order } from '../../core/api/models';
import { readProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { SignInNeeded } from '../../core/auth/auth';
import { I18n, WordKey } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { appStoreOf } from '../../core/order/app-stores';
import { paymentPage } from '../../core/order/payment-page';
import { ShopStore } from '../../core/shop/shop-store';
import { Icon } from '../../ui/icon';
import { renewalStage } from './renewal-view';

/**
 * How a delivered order's code goes on: when it is charged for next and how that is stopped, as easily as it was begun; or
 * the way to more time by hand.
 */
@Component({
  selector: 'shop-renewal-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon],
  host: { '(window:pageshow)': 'onPageShow($event)' },
  templateUrl: './renewal-card.html',
})
export class RenewalCard {
  readonly order = input.required<Order>();
  /** When the code ends, as the code itself says; null for one whose time has not begun. */
  readonly ends = input.required<string | null>();
  /** The order as a step left it. */
  readonly changed = output<Order>();

  private readonly api = inject(ShopApi);
  private readonly i18n = inject(I18n);
  private readonly shop = inject(ShopStore);
  private readonly document = inject(DOCUMENT);

  protected readonly busy = signal<'cancel' | 'resume' | 'methods' | null>(null);
  protected readonly asking = signal(false);
  protected readonly problem = signal<WordKey | null>(null);

  /**
   * Where more time is paid by hand: at the checkout of the length that was paid last, or on the plans page where the shop sells that no
   * more. Null where it sells the product no more.
   */
  protected readonly renewLink = computed(() => {
    const order = this.order();
    const product = this.shop.shop()?.products.find((p) => p.productId === order.productId && p.terms.length > 0);
    if (!product) return null;
    const renew = order.renewedOrderId ?? order.orderId;
    return product.terms.some((term) => term.termId === order.lastTermId)
      ? { path: ['/checkout', order.lastTermId], params: { renew } }
      : { path: ['/'], params: { renew, product: product.productId } };
  });

  /** The app store that charges for it, whose own page is where it is renewed and canceled. */
  protected readonly appStore = computed(() => appStoreOf(this.order()));

  protected readonly stage = computed(() => {
    const stage = renewalStage(this.order(), this.ends());
    if (stage === 'at-store') return this.appStore() ? stage : null;
    return (stage === 'by-hand' || stage === 'due') && !this.renewLink() ? null : stage;
  });

  protected readonly words = computed(() => {
    const subscription = this.order().subscription;
    const date = (time: string | null | undefined): string => (time ? this.i18n.date(time) : '');
    switch (this.stage()) {
      case 'active':
        return this.i18n.t('renewal.next', {
          price: subscription ? this.i18n.money(subscription.nextPrice, subscription.currency) : '',
          date: date(subscription?.nextChargeTime),
        });
      case 'charging':
        return this.i18n.t('renewal.charging');
      case 'problem':
        return this.i18n.t('renewal.problem', { date: date(subscription?.nextChargeTime) });
      case 'canceled':
        return this.i18n.t('renewal.canceled', { date: date(subscription?.paidUntilTime) });
      case 'last':
        return this.i18n.t('renewal.last');
      case 'waiting':
        return this.i18n.t('renewal.waiting');
      case 'due':
        return this.i18n.t('renewal.due', { date: date(this.ends()) });
      case 'at-store':
        return this.i18n.t('renewal.at_store', { store: this.appStore()?.name ?? '' });
      default:
        return this.i18n.t('renewal.by_hand');
    }
  });

  protected readonly question = computed(() =>
    this.i18n.t('renewal.cancel_question', { date: this.i18n.date(this.order().subscription?.paidUntilTime ?? '') }),
  );

  protected ask(): void {
    this.problem.set(null);
    this.asking.set(true);
  }

  protected keep(): void {
    this.asking.set(false);
  }

  protected async set(step: 'cancel' | 'resume'): Promise<void> {
    if (this.busy()) return;
    this.busy.set(step);
    this.problem.set(null);
    try {
      this.changed.emit(await this.api.setRenewal(this.order().orderId, step));
      this.asking.set(false);
    } catch (error) {
      if (!(error instanceof SignInNeeded)) {
        const code = readProblem(error).code;
        this.problem.set(code === 'subscription-ended' || code === 'subscription-not-found' ? 'renewal.over' : 'renewal.failed');
      }
    }
    this.busy.set(null);
  }

  /** The payment service's own page of the customer's methods, which comes back to this one. */
  protected async openMethods(): Promise<void> {
    if (this.busy()) return;
    this.busy.set('methods');
    this.problem.set(null);
    try {
      const { url } = await this.api.paymentMethods(new URL(`orders/${this.order().orderId}`, this.document.baseURI).href);
      const page = paymentPage(url, this.document.baseURI, this.i18n.language().code);
      if (page) {
        // busy while the browser leaves; onPageShow frees it if the customer comes back by Back
        this.document.location.assign(page);
        return;
      }
      this.problem.set('renewal.failed');
    } catch (error) {
      if (!(error instanceof SignInNeeded)) this.problem.set('renewal.failed');
    }
    this.busy.set(null);
  }

  protected onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) this.busy.set(null);
  }
}
