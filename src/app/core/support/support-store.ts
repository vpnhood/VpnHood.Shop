import { DOCUMENT, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ShopApi } from '../api/shop-api';
import { AuthService } from '../auth/auth';
import { safeUrl } from '../security/safe-url';
import { ShopStore } from '../shop/shop-store';

/** The shop's support, as every page's frame knows it. */
@Injectable({ providedIn: 'root' })
export class SupportStore {
  private readonly api = inject(ShopApi);
  private readonly auth = inject(AuthService);
  private readonly shop = inject(ShopStore);
  private readonly document = inject(DOCUMENT);

  /** Whether the customers write to the shop on these pages. */
  readonly isHere = computed(() => this.shop.shop()?.hasTickets === true);

  /** Whether the answer comes by email too. */
  readonly isMailed = computed(() => this.shop.shop()?.hasTicketMails === true);

  /** Where the shop helps elsewhere: a page of its own, or a mail address. */
  readonly address = computed(() => safeUrl(this.shop.shop()?.supportUrl, this.document.baseURI, true));

  /** How many of the customer's tickets have an answer they have not read. */
  readonly newAnswers = signal(0);

  constructor() {
    effect(() => {
      const isAsked = this.isHere() && this.auth.customer() !== null;
      untracked(() => {
        if (isAsked) void this.refresh();
        else this.newAnswers.set(0);
      });
    });
  }

  async refresh(): Promise<void> {
    const customerId = this.auth.customer()?.customerId;
    try {
      const count = await this.api.newAnswers();
      // not for whoever is signed in by now
      if (customerId === this.auth.customer()?.customerId) this.newAnswers.set(count);
    } catch {
      // the sign stays as it was: the support page itself says what can't be read
    }
  }
}
