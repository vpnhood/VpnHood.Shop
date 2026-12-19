import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService, SIGNED_OUT } from '../app/core/auth/auth';
import { initialOf } from '../app/core/brand/brand';
import { TranslatePipe } from '../app/core/i18n/t.pipe';
import { Notice } from '../app/core/notice';
import { ShopStore } from '../app/core/shop/shop-store';
import { Icon } from '../app/ui/icon';
import { LanguageMenu } from '../app/ui/language-menu';
import { Menu } from '../app/ui/menu';
import { BrandMark } from './brand-mark';

/**
 * The top bar: the brand at its start; at its end "My codes" and the customer's initial with Sign out, or "Sign in",
 * and the language menu. Its look is in layout.css, its parts in top-bar.html.
 */
@Component({
  selector: 'shop-top-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, TranslatePipe, BrandMark, Icon, LanguageMenu, Menu],
  host: { class: 'top-bar', role: 'banner' },
  templateUrl: './top-bar.html',
})
export class TopBar {
  protected readonly shop = inject(ShopStore);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notice = inject(Notice);

  protected readonly signingIn = signal(false);
  protected readonly initial = computed(() => {
    const customer = this.auth.customer();
    return initialOf(customer?.name || customer?.email);
  });

  protected async signIn(): Promise<void> {
    if (this.signingIn()) return;
    this.signingIn.set(true);
    this.notice.problem.set(null);
    try {
      // comes back only when the visitor returns without having signed in
      await this.auth.signIn();
    } catch {
      this.notice.problem.set('refusal.sign_in');
    } finally {
      this.signingIn.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl(`/${SIGNED_OUT}`);
  }
}
