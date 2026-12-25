import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order, OrderCode } from '../../core/api/models';
import { readProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { codeGroups } from '../../core/format/format';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { orderProductName } from '../../core/order/order-texts';
import { OrderWatch, WATCH_TIMES, WatchState } from '../../core/order/order-watch';
import { paymentPage } from '../../core/order/payment-page';
import { ShopStore } from '../../core/shop/shop-store';
import { SupportStore } from '../../core/support/support-store';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { RenewalCard } from './renewal-card';

/** `gone`: the shop has let go whoever made the code, so nobody can show it here again: there is nothing to try again. */
type CodeState = { readonly kind: 'loading' | 'failed' | 'gone' } | { readonly kind: 'ready'; readonly code: OrderCode };

/** Where the order stands, as the page shows it. */
type Stage = 'awaiting' | 'processing' | 'delivered' | 'canceled';

/** How long "Copied" stays on the button. */
const COPIED_MS = 2500;

/**
 * An order: where the payment page sends the customer back to. It waits for the payment and the delivery, then
 * shows the premium code, large, with the steps to use it and how it goes on.
 */
@Component({
  selector: 'shop-order-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status, RenewalCard],
  host: { class: 'view', '(document:visibilitychange)': 'onVisibilityChange()' },
  templateUrl: './order-page.html',
})
export class OrderPage {
  readonly orderId = input.required<string>();

  protected readonly i18n = inject(I18n);
  private readonly api = inject(ShopApi);
  private readonly auth = inject(AuthService);
  protected readonly shop = inject(ShopStore);
  protected readonly support = inject(SupportStore);
  private readonly document = inject(DOCUMENT);
  private readonly digits = viewChild<ElementRef<HTMLElement>>('digits');

  private readonly state = signal<WatchState>({ kind: 'loading' });
  protected readonly code = signal<CodeState>({ kind: 'loading' });
  protected readonly copied = signal(false);
  protected readonly copyFailed = signal(false);
  /** This page saw the order paid: a cancel after that means the money goes back. */
  private readonly sawPaid = signal(false);

  private watch: OrderWatch | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  /** How often the page asks again, in the page's language: "2 seconds". */
  protected readonly interval = computed(() => this.i18n.seconds(WATCH_TIMES.everyMs / 1000));

  protected readonly view = computed(() => {
    const state = this.state();
    if (state.kind === 'loading' || state.kind === 'not-found') return { kind: state.kind };
    if (state.kind === 'failed') return { kind: state.error instanceof SignInNeeded ? ('sign-in' as const) : ('failed' as const) };

    const order = state.order;
    let stage: Stage;
    if (order.status === 'Delivered') stage = 'delivered';
    else if (order.status === 'Canceled') stage = 'canceled';
    else if (order.status === 'Processing') stage = 'processing';
    // any other status is told by its payment page: an order that has one is not paid yet
    else stage = order.status === 'AwaitingPayment' || order.paymentUrl ? 'awaiting' : 'processing';

    return {
      kind: 'order' as const,
      order,
      stage,
      isRenewal: order.renewedOrderId !== null,
      gaveUp: state.kind === 'gave-up',
      paidBefore: this.sawPaid(),
      payUrl: stage === 'awaiting' ? paymentPage(order.paymentUrl, this.document.baseURI, this.i18n.language().code) : null,
      product: orderProductName(order, this.shop.shop(), (text, translations) => this.i18n.pick(text, translations)),
      duration: this.i18n.months(order.months),
      price: this.i18n.money(order.price, order.currency),
      date: this.i18n.date(order.createdTime),
      orderId: order.orderId,
      // the payment service's page of its invoice, once it is paid for
      invoice: this.invoiceOf(order),
      months: order.months,
      expirationTime: order.expirationTime,
    };
  });

  /** The order, once there is one to show. */
  protected readonly order = computed(() => {
    const view = this.view();
    return view.kind === 'order' ? view : null;
  });

  private invoiceOf(order: Order): { readonly text: string; readonly url: string | null } | null {
    return order.invoice
      ? {
          text: this.i18n.t('order.view_invoice', { number: order.invoice.number }),
          url: paymentPage(order.invoice.url, this.document.baseURI, this.i18n.language().code),
        }
      : null;
  }

  /** When the code ends, as the code itself says: its time may have begun, or been moved, since the order. */
  protected readonly ends = computed(() => {
    const code = this.code();
    return (code.kind === 'ready' ? code.code.expirationTime : null) ?? this.order()?.expirationTime ?? null;
  });

  /** The next payment of the code was refused: the one thing on the page that asks something of the customer. */
  protected readonly needsCustomer = computed(() => {
    const order = this.order();
    const subscription = order?.stage === 'delivered' ? order.order.subscription : null;
    return subscription?.status === 'Active' && subscription.hasPaymentProblem && !subscription.isCharging;
  });

  /** The code in fours, and digit by digit for a screen reader, which would read a group as one number. */
  protected readonly groups = computed(() => {
    const code = this.code();
    return code.kind === 'ready' ? codeGroups(code.code.accessCode) : [];
  });
  protected readonly spoken = computed(() =>
    this.groups()
      .map((group) => [...group].join(' '))
      .join(', '),
  );

  /** The shop switched the code off: it is shown, with a word that it does not work now. */
  protected readonly disabled = computed(() => {
    const code = this.code();
    return code.kind === 'ready' && !code.code.isEnabled;
  });

  /** When the code ends: a date, or its length from the first use. */
  protected readonly life = computed(() => {
    const view = this.view();
    const code = this.code();
    if (view.kind !== 'order' || code.kind !== 'ready') return '';
    const ends = this.ends();
    if (!ends) return this.i18n.t('order.works_first_use', { duration: view.duration });
    const date = this.i18n.date(ends);
    return this.i18n.t(new Date(ends).getTime() < Date.now() ? 'order.ended_on' : 'order.works_until', { date });
  });

  constructor() {
    effect((onCleanup) => {
      const orderId = this.orderId();
      const watch = new OrderWatch(
        () => this.api.orderById(orderId),
        (state) => this.onState(orderId, state),
      );
      untracked(() => {
        this.watch = watch;
        this.code.set({ kind: 'loading' });
        this.sawPaid.set(false);
        watch.start();
      });
      onCleanup(() => watch.stop());
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
  }

  /** The page's first read again, after it failed. */
  protected retry(): void {
    this.watch?.start();
  }

  /** The whole wait once more, after the page gave up. */
  protected checkAgain(): void {
    this.watch?.again();
  }

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }

  /** The order as a step of its renewal left it. */
  protected onChanged(order: Order): void {
    if (order.orderId === this.orderId()) this.state.set({ kind: 'done', order });
  }

  protected loadCode(): void {
    const orderId = this.orderId();
    this.code.set({ kind: 'loading' });
    this.api.code(orderId).then(
      (code) => {
        if (orderId === this.orderId()) this.code.set({ kind: 'ready', code });
      },
      (error: unknown) => {
        if (orderId === this.orderId()) this.code.set({ kind: readProblem(error).code === 'order-no-code' ? 'gone' : 'failed' });
      },
    );
  }

  protected async copy(): Promise<void> {
    const code = this.code();
    if (code.kind !== 'ready') return;
    this.copyFailed.set(false);
    try {
      // the 20 digits alone: the spaces are for the eye
      await navigator.clipboard.writeText(code.code.accessCode);
      this.copied.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), COPIED_MS);
    } catch {
      // No clipboard here (a page without HTTPS, or the browser said no): the code is selected, ready to copy by hand.
      const digits = this.digits()?.nativeElement;
      if (digits) this.document.getSelection()?.selectAllChildren(digits);
      this.copyFailed.set(true);
    }
  }

  /** A customer who comes back to the tab (from their bank's app) gets a fresh answer at once, not the page that gave up. */
  protected onVisibilityChange(): void {
    const kind = this.state().kind;
    if (this.document.visibilityState === 'visible' && (kind === 'waiting' || kind === 'gave-up')) this.watch?.again();
  }

  private onState(orderId: string, state: WatchState): void {
    if (orderId !== this.orderId()) return;
    this.state.set(state);
    if (state.kind === 'waiting' && state.order.status === 'Processing') this.sawPaid.set(true);
    if (state.kind === 'done' && state.order.status === 'Delivered') this.loadCode();
  }
}
