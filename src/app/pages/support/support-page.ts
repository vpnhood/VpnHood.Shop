import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Ticket } from '../../core/api/models';
import { readProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { AuthService, SignInNeeded } from '../../core/auth/auth';
import { I18n } from '../../core/i18n/i18n';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { ShopStore } from '../../core/shop/shop-store';
import { SupportStore } from '../../core/support/support-store';
import { ticketLabel } from '../../core/support/ticket-texts';
import { Icon } from '../../ui/icon';
import { Status } from '../../ui/status';
import { SupportElsewhere } from './support-elsewhere';

/** How many tickets one question asks for; the API gives 50 at most. */
const PAGE_SIZE = 20;

/** Support: what the customer wrote to the shop, the last written on first, and the way to write again. */
@Component({
  selector: 'shop-support-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon, Status, SupportElsewhere],
  host: { class: 'view' },
  templateUrl: './support-page.html',
})
export class SupportPage {
  private readonly api = inject(ShopApi);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18n);
  protected readonly shop = inject(ShopStore);
  protected readonly support = inject(SupportStore);

  private readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly tickets = signal<readonly Ticket[]>([]);
  /** What the older ones are asked for by; null where there are none. */
  protected readonly nextPageToken = signal<string | null>(null);
  protected readonly loadingMore = signal(false);
  protected readonly moreFailed = signal(false);

  protected readonly view = computed(() => {
    if (!this.shop.shop()) return 'loading';
    // someone who can't sign in finds the shop's other address here too, so the page leads nobody to the sign-in by itself
    if (!this.auth.customer()) return this.support.isHere() ? 'sign-in' : 'elsewhere';
    const state = this.state();
    if (state !== 'ready') return state;
    if (this.tickets().length > 0) return 'list';
    return this.support.isHere() ? 'empty' : 'elsewhere';
  });

  protected readonly rows = computed(() =>
    this.tickets().map((ticket) => ({
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      date: this.i18n.dateTime(ticket.lastMessageTime),
      label: ticketLabel(ticket),
    })),
  );

  protected readonly skeletonRows = [1, 2, 3];

  constructor() {
    effect(() => {
      if (this.shop.shop() && this.auth.customer()) untracked(() => void this.load());
    });
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const page = await this.api.tickets(PAGE_SIZE);
      this.tickets.set(page.tickets);
      this.nextPageToken.set(page.nextPageToken);
      this.state.set('ready');
    } catch (error) {
      if (error instanceof SignInNeeded) return;
      // a shop of a service without tickets has none of this customer's either
      if (readProblem(error).code === 'ticket-none-here') {
        this.tickets.set([]);
        this.state.set('ready');
      } else this.state.set('failed');
    }
  }

  protected async more(): Promise<void> {
    const pageToken = this.nextPageToken();
    if (!pageToken || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.moreFailed.set(false);
    try {
      const older = await this.api.tickets(PAGE_SIZE, pageToken);
      this.tickets.update((tickets) => [...tickets, ...older.tickets]);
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
