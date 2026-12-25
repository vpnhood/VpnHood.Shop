import { DOCUMENT, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { readDesign } from '../design/design';
import { DesignStore } from '../design/design-store';
import { Look } from '../design/look';
import { I18n } from '../i18n/i18n';
import { Notice } from '../notice';
import { ShopStore } from '../shop/shop-store';
import { PreviewChange, PreviewPage, readPreviewShop } from './preview-link';
import { SHOP_PREVIEW } from './shop-preview';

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
  private readonly notice = inject(Notice);
  private changes: Promise<void> = Promise.resolve();

  /** Begins to listen, in the language that the preview was opened in. Does nothing in a shop, which is no preview. */
  async start(): Promise<void> {
    if (!this.link) return;
    if (this.link.look) this.look.showSystem(this.link.look);
    // One change after the other, as they were said: a catalogue that is slow to come must not land on a later one's place.
    this.link.onChange((change) => {
      this.changes = this.changes.then(() => this.apply(change)).catch(() => undefined);
    });
    // A link that leads out of the shop (a file of the app, a store, the seller's own pages) would take the frame with
    // it, to a page that the frame's page does not let stand there: the shop stays, and says why.
    this.document.addEventListener(
      'click',
      (event) => {
        const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
        if (!(link instanceof HTMLAnchorElement) || link.origin === this.document.location.origin) return;
        event.preventDefault();
        this.notice.note.set('preview.no_link');
      },
      true,
    );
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
        // A product's page and a checkout are of the catalogue that was there before, wherever they were reached from: the
        // same page of the new one shows, and not that a plan is sold no more.
        await this.followCatalogue();
        return;
      case 'language':
        await this.i18n.use(change.language);
        return;
      case 'look':
        this.look.showSystem(change.look);
        return;
      case 'page':
        // already on such a page, as another product's checkout that its person walked to: the shop stays there
        if (!this.isOn(change.page)) await this.router.navigateByUrl(this.addressOf(change.page));
    }
  }

  private async followCatalogue(): Promise<void> {
    if (this.isOn('checkout')) await this.router.navigateByUrl(this.addressOf('checkout'));
    else if (this.isOn('product')) await this.router.navigateByUrl(this.addressOf('product'));
  }

  /** Whether the page that shows is of that kind, whichever product or length it is of. */
  private isOn(page: PreviewPage): boolean {
    const path = this.router.url.split(/[?#]/)[0] ?? '';
    switch (page) {
      case 'plans':
        return path === '/';
      case 'product':
        return path.startsWith('/products/');
      case 'checkout':
        return path.startsWith('/checkout/');
      case 'download':
        return path === '/download';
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
