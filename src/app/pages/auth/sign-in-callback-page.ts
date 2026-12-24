import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { readProblem } from '../../core/api/problem';
import { AuthService, SignInCanceled, SignInNeeded } from '../../core/auth/auth';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { Status } from '../../ui/status';

/**
 * Where the sign-in service sends the browser back to. It ends the sign-in, tells the shop who signed in, and goes on
 * to the page the customer came from.
 */
@Component({
  selector: 'shop-sign-in-callback-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Status],
  host: { class: 'view' },
  template: `
    @switch (state()) {
      @case ('working') {
        <div class="status" role="status">
          <span class="status__icon"><span class="spinner"></span></span>
          <h1 class="status__title">{{ 'auth.signing_in' | t }}</h1>
        </div>
      }
      @case ('canceled') {
        <shop-status icon="info" tone="neutral" [title]="'auth.canceled_title' | t" [text]="'auth.needed_text' | t">
          <button type="button" class="button button--primary" (click)="signInAgain()">{{ 'nav.sign_in' | t }}</button>
          <a class="button button--outline" routerLink="/">{{ 'app.see_plans' | t }}</a>
        </shop-status>
      }
      @case ('not-verified') {
        <shop-status icon="info" tone="warning" [title]="'auth.not_verified_title' | t" [text]="'auth.not_verified_text' | t">
          <button type="button" class="button button--primary" (click)="signInAgain()">{{ 'auth.sign_in_again' | t }}</button>
        </shop-status>
      }
      @case ('no-answer') {
        <shop-status icon="offline" tone="neutral" [title]="'shop.unreachable_title' | t" [text]="'refusal.network' | t">
          <button type="button" class="button button--primary" (click)="finish()">{{ 'app.try_again' | t }}</button>
        </shop-status>
      }
      @default {
        <shop-status icon="info" tone="neutral" [title]="'auth.failed_title' | t" [text]="'auth.failed_text' | t">
          <button type="button" class="button button--primary" (click)="signInAgain()">{{ 'auth.sign_in_again' | t }}</button>
        </shop-status>
      }
    }
  `,
})
export class SignInCallbackPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly state = signal<'working' | 'canceled' | 'failed' | 'not-verified' | 'no-answer'>('working');
  /** Where the customer was going. Read once: the sign-in service's answer in the address can't be used twice. */
  private returnTo: string | null = null;

  constructor() {
    void this.finish();
  }

  protected async finish(): Promise<void> {
    this.state.set('working');
    try {
      this.returnTo ??= await this.auth.readSignIn();
    } catch (error) {
      // Nothing to read: the address was opened a second time, or the sign-in was not finished there.
      // A customer who is signed in all the same (the page loaded again) just goes on.
      if (this.auth.customer()) {
        await this.router.navigateByUrl('/', { replaceUrl: true });
      } else if (error instanceof SignInCanceled) {
        this.returnTo = error.returnTo;
        this.state.set('canceled');
      } else {
        this.state.set('failed');
      }
      return;
    }

    try {
      await this.auth.tellShop();
      // the callback's address leaves the history, so Back does not land on a used answer
      await this.router.navigateByUrl(this.returnTo, { replaceUrl: true });
    } catch (error) {
      const problem = readProblem(error);
      if (problem.code === 'email-not-verified') this.state.set('not-verified');
      else if (problem.status === 0 && !(error instanceof SignInNeeded)) this.state.set('no-answer');
      else this.state.set('failed');
    }
  }

  protected signInAgain(): void {
    this.auth.signIn({ returnTo: this.returnTo ?? '/' }).catch(() => this.state.set('no-answer'));
  }
}
