import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PriceFacts, Product, Quote, Term } from '../../core/api/models';
import { readProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { DesignStore } from '../../core/design/design-store';
import { strikePrice } from '../../core/format/format';
import { nextPaymentTime, renewalTerms } from '../../core/format/renewal';
import { I18n, WordKey, WordParams } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { paymentPage } from '../../core/order/payment-page';
import { ShopStore } from '../../core/shop/shop-store';
import { firstText } from '../../core/util/first-text';
import { newGuid } from '../../core/util/guid';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { CodeResult, outcomeText, refusalText } from './checkout-texts';

/**
 * The checkout: what is bought and what it costs, a box for a promotion code, and the button that pays. Where a code can renew by
 * itself it asks nothing, as that is chosen on the payment page: beside that button it says what each choice there charges, now and
 * later, and how it is stopped. Anyone may look; paying needs the sign-in, which comes back here with the plan and the code still chosen.
 */
@Component({
  selector: 'shop-checkout-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status],
  host: { class: 'view', '(window:pageshow)': 'onPageShow($event)' },
  templateUrl: './checkout-page.html',
})
export class CheckoutPage {
  readonly termId = input.required<string>();
  /** A promotion code in the address (`?promo=`), applied as if typed. It is how the code outlasts the sign-in. */
  readonly promo = input(undefined, { transform: firstText });
  /** The order whose code is to run on (`?renew=`); a new code is bought without it. */
  readonly renew = input(undefined, { transform: firstText });

  protected readonly shop = inject(ShopStore);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ShopApi);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly designs = inject(DesignStore);
  private readonly injector = inject(Injector);

  /** What is in the code's box. */
  protected readonly typed = signal('');
  /** The code's box is open, in a shop whose design keeps it behind a link: the visitor asked for it, or came with a code. */
  private readonly boxOpened = signal(false);
  /** What became of the code in the address. */
  private readonly checked = signal<{ readonly code: string; readonly result: CodeResult } | null>(null);
  /** The API's own price for what is chosen now; until it answers, the price the plans page listed is shown. */
  private readonly quoted = signal<{ readonly termId: string; readonly currency: string; readonly quote: Quote } | null>(null);
  protected readonly quoting = signal(false);
  /** When the code that is renewed ends, once its order is read: null for a new code. */
  private readonly codeEnds = signal<string | null>(null);
  /** A refusal, said beside the button. */
  protected readonly problem = signal<{ readonly text: WordKey; readonly params?: WordParams } | null>(null);
  protected readonly busy = signal<'sign-in' | 'payment' | null>(null);
  /** The API says the term is not sold any more. */
  private readonly withdrawn = signal(false);

  private asks = 0;
  // One id for one purchase as shown: a second press, or a lost answer, then answers the same order. Another price
  // or code is another purchase and gets an id of its own.
  private requestId = newGuid();
  private requestFor = '';

  /** The term and its product; undefined while the shop loads, null when the shop does not sell it. */
  private readonly found = computed<{ readonly product: Product; readonly term: Term } | null | undefined>(() => {
    const shop = this.shop.shop();
    if (!shop) return undefined;
    for (const product of shop.products) {
      const term = product.terms.find((t) => t.termId === this.termId());
      if (term) return { product, term };
    }
    return null;
  });

  /** The currency to pay in: the customer's choice where the term has a price in it, else the shop's first that has one. */
  private readonly currency = computed(() => {
    const prices = this.found()?.term.prices ?? [];
    const has = (currency: string | null): boolean => prices.some((price) => price.currency === currency);
    const chosen = this.shop.currency();
    if (has(chosen)) return chosen;
    return this.shop.shop()?.currencies.find(has) ?? prices[0]?.currency ?? null;
  });

  private readonly facts = computed<PriceFacts | null>(() => {
    const found = this.found();
    const currency = this.currency();
    if (!found || !currency) return null;
    const quoted = this.quoted();
    if (quoted?.termId === found.term.termId && quoted.currency === currency) return quoted.quote;
    return found.term.prices.find((price) => price.currency === currency) ?? null;
  });

  /** How long the code works for the first payment: the API's own price says it, with the months an offer adds. */
  private readonly months = computed(() => {
    const quote = this.quoted()?.quote;
    return quote && quote === this.facts() ? quote.months : (this.found()?.term.months ?? 0);
  });

  protected readonly gone = computed(() => this.withdrawn() || this.found() === null || (this.found() !== undefined && !this.facts()));

  /** Everything the page shows about the purchase, as text in the page's language. */
  protected readonly view = computed(() => {
    const found = this.found();
    const currency = this.currency();
    const facts = this.facts();
    if (!found || !currency || !facts) return null;
    const was = strikePrice(facts);
    const price = this.i18n.money(facts.price, currency);
    const canRenew = found.product.canAutoRenew;
    return {
      // whom the customer buys from: neither who made this page nor who takes the payment
      seller: this.shop.shop()?.name ?? '',
      product: this.i18n.pick(found.product.name, found.product.nameTranslations),
      duration: this.i18n.months(this.months()),
      payOnce: !canRenew,
      // nothing is paid today, so there is no payment page to choose on: nothing is charged later either
      free: canRenew && facts.price === 0,
      choice: canRenew && facts.price > 0 ? this.choiceOf(facts, price, found.term.months) : null,
      price,
      was: was === null ? null : this.i18n.money(was, currency),
      monthly: found.term.months > 1 ? this.i18n.money(facts.monthlyPrice, currency) : null,
      promotion: facts.promotionLabel ? this.i18n.pick(facts.promotionLabel, facts.promotionLabelTranslations) : null,
    };
  });

  /** What became of the code, in the page's own words. */
  protected readonly outcome = computed(() => {
    const checked = this.checked();
    if (!checked) return null;
    return {
      applied: checked.result === 'Applied',
      text: this.i18n.t(outcomeText(checked.result), { code: this.i18n.ltr(checked.code) }),
    };
  });

  /**
   * What an applied code changed, as a line of its own in the sums: the money it saves, and the months it adds. A code
   * that lowers the price where an offer for everyone would have added months has fewer months, and the line says that
   * as plainly. Null while the API has not said it of the price that shows, and for a code that changes neither.
   */
  protected readonly codeLine = computed(() => {
    const checked = this.checked();
    const quote = this.quoted()?.quote;
    const currency = this.currency();
    if (checked?.result !== 'Applied' || !quote || quote !== this.facts() || !currency) return null;

    const saving = quote.codeSaving ?? 0;
    const months = quote.codeMonths ?? 0;
    if (saving <= 0 && months === 0) return null;
    const duration = this.i18n.months(Math.abs(months));
    // The line above it is what the purchase costs without the code, so that the three add up: an offer for everyone may
    // have lowered the price before the code did, and the price it is struck against is the one before both.
    const base = quote.price + Math.max(saving, 0);
    const reference = quote.priorPrice ?? quote.listPrice;
    return {
      label: this.i18n.t('checkout.code_line', { code: this.i18n.ltr(checked.code) }),
      promotion: quote.promotionLabel ? this.i18n.pick(quote.promotionLabel, quote.promotionLabelTranslations) : null,
      base: this.i18n.money(base, currency),
      // 8.20 and 1.10 make a hair less than 9.30 as a computer adds them: such a price is not struck against itself
      was: reference - base > 1e-6 ? this.i18n.money(reference, currency) : null,
      saving: saving > 0 ? this.i18n.money(-saving, currency) : null,
      months: months > 0 ? this.i18n.t('checkout.code_months', { duration }) : null,
      fewer: months < 0 ? this.i18n.t('checkout.code_months_fewer', { duration }) : null,
    };
  });

  protected readonly canApply = computed(() => this.typed().trim() !== '' && !this.quoting());

  /**
   * Whether the code's box shows. A design may keep it behind a link, for a shop that seldom gives codes: it opens then
   * for a visitor who asks for it or comes with a code, and stays open, so that no field goes away under a hand.
   */
  protected readonly boxShown = computed(() => this.designs.design().choice('checkout.code_box') === 'open' || this.boxOpened());

  /**
   * Whether the button that pays waits: for a step it began, or, for a customer, for the price the API is being
   * asked about. An order names the price the customer sees, so none goes out while that price is on its way.
   */
  protected readonly waits = computed(() => this.busy() !== null || (this.quoting() && this.auth.customer() !== null));

  /** The way back to the plans: to the ones that renew the same code, where one is renewed, and with the promotion code. */
  protected readonly plansParams = computed(() => {
    const renew = this.renew();
    const product = this.found()?.product.productId;
    const promo = this.promo()?.trim();
    return { ...(renew && product ? { renew, product } : {}), ...(promo ? { promo } : {}) };
  });

  constructor() {
    // the box shows the code the address carries
    effect(() => {
      const code = this.promo()?.trim() ?? '';
      this.typed.set(code);
      if (code) this.boxOpened.set(true);
    });

    // The API prices what is chosen: at the start, again for another currency or code, and once it is known whose code is to run on.
    effect(() => {
      const termId = this.found()?.term.termId;
      const currency = this.currency();
      const code = this.promo()?.trim() || null;
      this.auth.customer();
      if (termId && currency) untracked(() => void this.ask(termId, currency, code));
    });

    // The day a renewed code is charged for again counts from its end, which is told to its customer alone.
    effect(() => {
      const renew = this.auth.customer() ? this.renew() : undefined;
      if (renew) untracked(() => void this.readCodeEnd(renew));
    });

    // a visitor here is likely to sign in next
    effect(() => {
      if (this.shop.shop() && !this.auth.customer()) untracked(() => this.auth.warmUp());
    });
  }

  protected applyCode(event: Event): void {
    // the form is never sent anywhere: the page asks the API itself
    event.preventDefault();
    const code = this.typed().trim();
    const termId = this.found()?.term.termId;
    const currency = this.currency();
    if (!code || !termId || !currency || this.quoting()) return;

    if (code === (this.promo()?.trim() ?? '')) void this.ask(termId, currency, code);
    else this.setPromo(code);
  }

  protected removeCode(): void {
    this.setPromo(null);
  }

  /** Opens the code's box from its link, and puts the keyboard in it: that is what the visitor asked for. */
  protected showBox(): void {
    this.boxOpened.set(true);
    afterNextRender(() => this.document.getElementById('promo')?.focus(), { injector: this.injector });
  }

  protected async pay(): Promise<void> {
    const found = this.found();
    const currency = this.currency();
    const facts = this.facts();
    if (this.busy() || !found || !currency || !facts) return;
    this.problem.set(null);

    if (!this.auth.customer()) {
      this.busy.set('sign-in');
      try {
        // the address holds the plan and the code, so the sign-in comes back with both
        await this.auth.signIn();
      } catch {
        this.problem.set({ text: 'refusal.sign_in' });
      }
      this.busy.set(null);
      return;
    }
    if (this.quoting()) return;

    const checked = this.checked();
    const code = checked?.result === 'Applied' ? checked.code : undefined;
    const renew = this.renew();
    const steps = found.product.canAutoRenew ? facts.steps : undefined;
    const purchase = JSON.stringify([found.term.termId, currency, facts.price, this.months(), steps, code, renew]);
    if (purchase !== this.requestFor) {
      this.requestFor = purchase;
      this.requestId = newGuid();
    }

    this.busy.set('payment');
    try {
      const order = await this.api.order({
        requestId: this.requestId,
        termId: found.term.termId,
        currency,
        price: facts.price,
        months: this.months(),
        // all that the customer was shown here, so that nothing else can be charged later if they choose so on the payment page
        ...(steps ? { steps } : {}),
        ...(code ? { promotionCode: code } : {}),
        ...(renew ? { renewedOrderId: renew } : {}),
        returnUrl: new URL('orders/', this.document.baseURI).href,
      });
      const page = paymentPage(order.paymentUrl, this.document.baseURI, this.i18n.language().code);
      if (order.status === 'AwaitingPayment' && page) {
        // the button stays busy while the browser leaves; onPageShow frees it if the customer comes back by Back
        this.document.location.assign(page);
        return;
      }
      // answered again for an order that is paid or canceled by now: its own page says which
      await this.router.navigate(['/orders', order.orderId]);
    } catch (error) {
      if (!(error instanceof SignInNeeded)) {
        const problem = readProblem(error);
        this.problem.set({ text: refusalText(problem), params: { currency } });
        // the id was used for another purchase: the next press takes a new one
        if (problem.code === 'request-id-used') this.requestFor = '';
        // the new price shows at once, so the next press pays it
        if (problem.code === 'order-price-changed') void this.ask(found.term.termId, currency, this.promo()?.trim() || null);
      }
    }
    this.busy.set(null);
  }

  /** Back from the payment or the sign-in page, where the browser kept this page as it was left. */
  protected onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) this.busy.set(null);
  }

  /**
   * What each choice on the payment page charges: today, and with Recurring Payment later too, with the next date and how to stop it.
   * Whoever pays once agrees to today's payment alone.
   */
  private choiceOf(
    facts: PriceFacts,
    price: string,
    months: number,
  ): { readonly recurring: string; readonly next: string; readonly once: string } {
    const { rate, offered } = renewalTerms(facts, months, this.i18n);
    const recurring =
      offered === null || offered === 1
        ? this.i18n.t('checkout.agree', { price, rate })
        : this.i18n.t('checkout.agree_after', { price, count: this.i18n.number(offered), rate });

    // no day is named while it isn't known when the renewed code ends
    const codeEnds = this.codeEnds();
    const date = this.i18n.date(nextPaymentTime(this.months(), codeEnds).toISOString());
    const next = this.renew() && !codeEnds ? this.i18n.t('checkout.agree_next_end') : this.i18n.t('checkout.agree_next', { date });
    return { recurring, next, once: this.i18n.t('checkout.once_text', { price }) };
  }

  private async readCodeEnd(orderId: string): Promise<void> {
    try {
      this.codeEnds.set((await this.api.orderById(orderId)).expirationTime);
    } catch {
      // The page says it without the day. Whether the code can be renewed is told when it is ordered.
    }
  }

  /** The code is kept in the address, beside what else is there. */
  private setPromo(code: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { promo: code },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private async ask(termId: string, currency: string, code: string | null): Promise<void> {
    // whose code it is, is told to its customer alone
    const renew = this.auth.customer() ? this.renew() : undefined;
    // the last question's answer is the one that counts
    const ask = ++this.asks;
    this.quoting.set(true);
    try {
      const quote = await this.api.quote({
        termId,
        currency,
        ...(code ? { promotionCode: code } : {}),
        ...(renew ? { renewedOrderId: renew } : {}),
      });
      if (ask !== this.asks) return;
      this.quoted.set({ termId, currency, quote });
      this.checked.set(code ? { code, result: quote.codeOutcome ?? 'failed' } : null);
    } catch (error) {
      if (ask !== this.asks) return;
      const problem = readProblem(error);
      if (problem.code === 'term-not-found') this.withdrawn.set(true);
      else if (problem.code === 'price-not-found') this.problem.set({ text: 'refusal.no_price', params: { currency } });
      // Without an answer the listed price stays on show. That is safe: an order names its price, and the API
      // refuses one that is not the price any more.
      this.checked.set(code ? { code, result: 'failed' } : null);
    } finally {
      if (ask === this.asks) this.quoting.set(false);
    }
  }
}
