import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService, SIGNED_OUT } from '../app/core/auth/auth';
import { DesignStore } from '../app/core/design/design-store';
import { TranslatePipe } from '../app/core/i18n/t.pipe';
import { Notice } from '../app/core/notice';
import { ShopStore } from '../app/core/shop/shop-store';
import { SupportStore } from '../app/core/support/support-store';
import { Avatar } from '../app/ui/avatar';
import { Icon } from '../app/ui/icon';
import { LanguageMenu } from '../app/ui/language-menu';
import { Menu } from '../app/ui/menu';
import { BrandMark } from './brand-mark';

/**
 * The top bar: the brand at its start; then "Download", "My codes", the language menu and, at the bar's end, the customer's initials
 * with their invoices, Support and Sign out, or "Sign in". Its look is in layout.css, its parts in top-bar.html.
 */
@Component({
  selector: 'shop-top-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, TranslatePipe, Avatar, BrandMark, Icon, LanguageMenu, Menu],
  host: { class: 'top-bar', role: 'banner' },
  templateUrl: './top-bar.html',
})
export class TopBar {
  protected readonly shop = inject(ShopStore);
  protected readonly auth = inject(AuthService);
  protected readonly support = inject(SupportStore);
  private readonly router = inject(Router);
  private readonly notice = inject(Notice);
  private readonly designs = inject(DesignStore);

  protected readonly signingIn = signal(false);

  /** Whether the shop's name stands beside its icon: always for a shop without one, else as its design has it. */
  protected readonly showsName = computed(() => {
    const shop = this.shop.shop();
    return this.designs.design().toggle('header.name') || !(shop?.iconUrl || shop?.darkIconUrl);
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
