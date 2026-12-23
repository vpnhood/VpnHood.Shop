import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { Status } from '../../ui/status';

/**
 * Starts a sign-in by itself (OpenID Connect's initiate_login_uri). The sign-in service sends a customer here whose
 * sign-in ended away from the tab it began in, as by a link in a mail opened on a phone: it knows them by then, so the
 * shop has them signed in with nothing to press. It asks only the shop's own sign-in service, whatever the address says.
 */
@Component({
  selector: 'shop-sign-in-start-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Status],
  host: { class: 'view' },
  template: `
    @if (hasNoAnswer()) {
      <shop-status icon="offline" tone="neutral" [title]="'shop.unreachable_title' | t" [text]="'refusal.network' | t">
        <button type="button" class="button button--primary" (click)="start()">{{ 'app.try_again' | t }}</button>
      </shop-status>
    } @else {
      <div class="status" role="status">
        <span class="status__icon"><span class="spinner"></span></span>
        <h1 class="status__title">{{ 'auth.signing_in' | t }}</h1>
      </div>
    }
  `,
})
export class SignInStartPage {
  private readonly auth = inject(AuthService);

  protected readonly hasNoAnswer = signal(false);

  constructor() {
    void this.start();
  }

  protected async start(): Promise<void> {
    this.hasNoAnswer.set(false);
    try {
      // this page leaves the history, so Back does not start the sign-in again
      await this.auth.signIn({ returnTo: '/', replace: true });
    } catch {
      this.hasNoAnswer.set(true);
    }
  }
}
