import { DOCUMENT, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { readDesign } from '../design/design';
import { DesignStore } from '../design/design-store';
import { Look } from '../design/look';
import { I18n } from '../i18n/i18n';
import { ShopStore } from '../shop/shop-store';
import { PreviewChange, PreviewPage, SHOP_PREVIEW, readPreviewShop } from './preview-link';

/** Does what the page that frames a preview says: another design, another shop, another language, another page. */
@Injectable({ providedIn: 'root' })
export class Preview {
  private readonly link = inject(SHOP_PREVIEW);
  private readonly document = inject(DOCUMENT);
  private readonly designs = inject(DesignStore);
  private readonly look = inject(Look);
  private readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);

  /** Begins to listen, in the language that the preview was opened in. Does nothing in a shop, which is no preview. */
  async start(): Promise<void> {
    if (!this.link) return;
    if (this.link.look) this.look.showSystem(this.link.look);
    this.link.onChange((change) => void this.apply(change));
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => this.link?.tellShown(event.urlAfterRedirects));
    if (this.link.language) await this.i18n.use(this.link.language);
  }

  private async apply(change: PreviewChange): Promise<void> {
    if (!this.link) return;
    switch (change.type) {
      case 'design':
        this.designs.show(readDesign(change.design));
        this.look.applyDesign();
        return;
      case 'shop':
        // a sample that can't be read leaves no shop to show: the page says that it is not there
        this.link.shop = await readPreviewShop(change.shop, change.sample, this.document.baseURI).catch(() => null);
        await this.shop.load();
        return;
      case 'language':
        await this.i18n.use(change.language);
        return;
      case 'look':
        this.look.showSystem(change.look);
        return;
      case 'page':
        await this.router.navigateByUrl(this.addressOf(change.page));
    }
  }

  /** A page's address in the shop that is shown: of its first product and that product's first length, where a page needs one. */
  private addressOf(page: PreviewPage): string {
    const product = this.shop.shop()?.products[0];
    const term = product?.terms[0];
    switch (page) {
      case 'plans':
        return '/';
      case 'product':
        return product ? `/products/${product.productId}` : '/';
      case 'checkout':
        return term ? `/checkout/${term.termId}` : '/';
      case 'download':
        return '/download';
    }
  }
}
