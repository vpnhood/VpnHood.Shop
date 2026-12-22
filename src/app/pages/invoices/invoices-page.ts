import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Invoice } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { paymentPage } from '../../core/order/payment-page';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';

/** How many invoices one question asks for; the API gives 50 at most. */
const PAGE_SIZE = 20;

/**
 * Invoices: what the customer was given in writing for their money, the newest first: an invoice of each order they paid, and a
 * credit note where money went back. Each opens on the payment service's page, to read, print or save.
 */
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
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);

  protected readonly state = signal<'loading' | 'ready' | 'failed' | 'sign-in'>('loading');
  private readonly invoices = signal<readonly Invoice[]>([]);
  /** What the older ones are asked for by; null where there are none. */
  protected readonly nextPageToken = signal<string | null>(null);
  protected readonly loadingMore = signal(false);
  protected readonly moreFailed = signal(false);

  protected readonly rows = computed(() =>
    this.invoices().map((invoice) => ({
      number: invoice.number,
      title: this.i18n.t(invoice.kind === 'CreditNote' ? 'invoices.credit_note' : 'invoices.row', { number: invoice.number }),
      date: this.i18n.date(invoice.issuedTime, 'medium'),
      amount: this.i18n.money(invoice.amount, invoice.currency),
      url: paymentPage(invoice.url, this.document.baseURI, this.i18n.language().code),
    })),
  );

  protected readonly skeletonRows = [1, 2, 3];

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const page = await this.api.invoices(PAGE_SIZE);
      this.invoices.set(page.invoices);
      this.nextPageToken.set(page.nextPageToken);
      this.state.set('ready');
    } catch (error) {
      this.state.set(error instanceof SignInNeeded ? 'sign-in' : 'failed');
    }
  }

  protected async more(): Promise<void> {
    const pageToken = this.nextPageToken();
    if (!pageToken || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.moreFailed.set(false);
    try {
      const older = await this.api.invoices(PAGE_SIZE, pageToken);
      this.invoices.update((invoices) => [...invoices, ...older.invoices]);
      this.nextPageToken.set(older.nextPageToken);
    } catch (error) {
      if (!(error instanceof SignInNeeded)) this.moreFailed.set(true);
    }
    this.loadingMore.set(false);
  }

  protected signIn(): void {
    void this.auth.signIn().catch(() => undefined);
  }
}
