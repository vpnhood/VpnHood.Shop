import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WordKey } from '../app/core/i18n/i18n';
import { TranslatePipe } from '../app/core/i18n/t.pipe';
import { safeUrl } from '../app/core/security/safe-url';
import { ShopStore } from '../app/core/shop/shop-store';
import { SupportStore } from '../app/core/support/support-store';

/** The footer: the shop's terms, privacy and support, each only when the API gives it. Its support is a page here, or an address of its own. */
@Component({
  selector: 'shop-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  host: { class: 'footer', role: 'contentinfo', '[hidden]': 'links().length === 0 && !support.isHere()' },
  template: `
    <nav class="footer__links" [attr.aria-label]="'nav.shop_links' | t">
      @for (link of links(); track link.text) {
        <a class="footer__link" [href]="link.address" target="_blank" rel="noopener noreferrer">{{ link.text | t }}</a>
      }
      @if (support.isHere()) {
        <a class="footer__link" routerLink="/support">{{ 'footer.support' | t }}</a>
      }
    </nav>
  `,
})
export class Footer {
  protected readonly support = inject(SupportStore);
  private readonly shop = inject(ShopStore);
  private readonly document = inject(DOCUMENT);

  protected readonly links = computed(() => {
    const shop = this.shop.shop();
    if (!shop) return [];
    const base = this.document.baseURI;
    const all: { text: WordKey; address: string | null }[] = [
      { text: 'footer.terms', address: safeUrl(shop.termsOfUseUrl, base) },
      { text: 'footer.privacy', address: safeUrl(shop.privacyPolicyUrl, base) },
      { text: 'footer.support', address: this.support.isHere() ? null : this.support.address() },
    ];
    return all.filter((link): link is { text: WordKey; address: string } => link.address !== null);
  });
}
