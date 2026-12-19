import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject } from '@angular/core';
import { WordKey } from '../app/core/i18n/i18n';
import { TranslatePipe } from '../app/core/i18n/t.pipe';
import { safeUrl } from '../app/core/security/safe-url';
import { ShopStore } from '../app/core/shop/shop-store';

/** The footer: the shop's terms, privacy and support links, each only when the API gives it. */
@Component({
  selector: 'shop-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'footer', role: 'contentinfo', '[hidden]': 'links().length === 0' },
  template: `
    <nav class="footer__links" [attr.aria-label]="'nav.shop_links' | t">
      @for (link of links(); track link.text) {
        <a class="footer__link" [href]="link.address" target="_blank" rel="noopener noreferrer">{{ link.text | t }}</a>
      }
    </nav>
  `,
})
export class Footer {
  private readonly shop = inject(ShopStore);
  private readonly document = inject(DOCUMENT);

  protected readonly links = computed(() => {
    const shop = this.shop.shop();
    if (!shop) return [];
    const base = this.document.baseURI;
    const all: { text: WordKey; address: string | null }[] = [
      { text: 'footer.terms', address: safeUrl(shop.termsOfUseUrl, base) },
      { text: 'footer.privacy', address: safeUrl(shop.privacyPolicyUrl, base) },
      // a shop may give a mail address for its support
      { text: 'footer.support', address: safeUrl(shop.supportUrl, base, true) },
    ];
    return all.filter((link): link is { text: WordKey; address: string } => link.address !== null);
  });
}
