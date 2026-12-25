import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Footer } from '../theme/footer';
import { TopBar } from '../theme/top-bar';
import { SHOP_CONFIG } from './core/config';
import { SHOP_PREVIEW } from './core/preview/shop-preview';
import { TranslatePipe } from './core/i18n/t.pipe';
import { Notice } from './core/notice';
import { ShopStore } from './core/shop/shop-store';
import { Icon } from './ui/icon';
import { Status } from './ui/status';

/**
 * The frame of every page: the top bar, the page, the footer. A shop that is not there, or a service that does not
 * answer, takes the whole page as one message with "Try again".
 */
@Component({
  selector: 'shop-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, TranslatePipe, TopBar, Footer, Icon, Status],
  host: { class: 'shell' },
  templateUrl: './app.html',
})
export class App {
  protected readonly shop = inject(ShopStore);
  protected readonly notice = inject(Notice);
  private readonly config = inject(SHOP_CONFIG);
  private readonly preview = inject(SHOP_PREVIEW);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  constructor() {
    // A new page starts at its top for a keyboard and a screen reader too: the page's column takes the focus.
    // Not for the first page, and not when only the address's query changed (a promotion code typed at the checkout).
    let path: string | null = null;
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        const next = event.urlAfterRedirects.split(/[?#]/)[0] ?? '';
        const moved = path !== null && path !== next;
        path = next;
        if (!moved) return;
        this.notice.problem.set(null);
        this.notice.note.set(null);
        // a preview is moved by the page that frames it, whose own form keeps the keyboard
        if (!this.preview) this.main().nativeElement.focus({ preventScroll: true });
      });
  }

  protected retry(): void {
    // the configuration is read once, before the app starts: without it only a fresh load can help
    if (this.config) void this.shop.load();
    else location.reload();
  }

  protected skipToContent(event: Event): void {
    // a plain "#main" link would lead to the first page: the base address of the page is "/"
    event.preventDefault();
    this.main().nativeElement.focus();
  }
}
