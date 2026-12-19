import { Injectable, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18n, WordKey } from './i18n/i18n';
import { ShopStore } from './shop/shop-store';

/** A route's title is a key of the dictionary: the tab then says it in the page's language, with the shop's name. */
export const pageTitle = (key: WordKey): WordKey => key;

/**
 * The browser tab's title: the shop's name, after the page's own name where it has one ("Checkout · Falcon VPN").
 * It follows the language. Before the shop is known, the title `index.html` came with stays.
 */
@Injectable()
export class ShopTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(I18n);
  private readonly shop = inject(ShopStore);
  private readonly page = signal<WordKey | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const shop = this.shop.shop()?.name;
      if (!shop) return;
      const page = this.page();
      this.title.setTitle(page ? this.i18n.t('title.pattern', { page: this.i18n.t(page), shop }) : shop);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.page.set(this.buildTitle(snapshot) as WordKey | undefined);
  }
}
