import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { Status } from '../../ui/status';

/** Where a sign-out ends, here or back from the sign-in service. */
@Component({
  selector: 'shop-signed-out-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Status],
  host: { class: 'view' },
  template: `
    <shop-status icon="check" tone="success" [title]="'auth.signed_out_title' | t" [text]="'auth.signed_out_text' | t">
      <a class="button button--primary" routerLink="/">{{ 'app.see_plans' | t }}</a>
      <button type="button" class="button button--outline" (click)="signIn()">{{ 'nav.sign_in' | t }}</button>
    </shop-status>
  `,
})
export class SignedOutPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    // the page would not be true for someone who is signed in: they opened an old address
    if (this.auth.customer()) void this.router.navigateByUrl('/', { replaceUrl: true });
  }

  protected signIn(): void {
    void this.auth.signIn({ returnTo: '/' }).catch(() => undefined);
  }
}
