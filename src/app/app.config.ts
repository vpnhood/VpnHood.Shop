import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  PreloadAllModules,
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withPreloading,
} from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth';
import { authInterceptor } from './core/auth/auth.interceptor';
import { SHOP_CONFIG, ShopConfig } from './core/config';
import { Design } from './core/design/design';
import { SHOP_DESIGN } from './core/design/design-store';
import { Look } from './core/design/look';
import { I18n } from './core/i18n/i18n';
import type { OpenPreview } from './core/preview/preview-start';
import { SHOP_PREVIEW } from './core/preview/shop-preview';
import { ShopStore } from './core/shop/shop-store';
import { ShopTitle } from './core/title';

/**
 * The app for one shop: `config` is what `shop.config.json` held, null where it could not be read, and `design` the
 * shop's design, or the default look. `preview` is what a preview brings, where the page that frames it says what the
 * app shows; null in a shop, whose page loads nothing of a preview's code.
 */
export function appConfig(config: ShopConfig | null, design: Design, preview: OpenPreview | null = null): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      { provide: SHOP_CONFIG, useValue: config },
      { provide: SHOP_DESIGN, useValue: design },
      { provide: SHOP_PREVIEW, useValue: preview?.link ?? null },
      provideRouter(
        routes,
        // a route's parameters and its query reach the page as inputs
        withComponentInputBinding(),
        withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
        withPreloading(PreloadAllModules),
      ),
      { provide: TitleStrategy, useClass: ShopTitle },
      // HttpClient uses fetch, Angular's default
      // a preview answers its calls itself: none of them leaves the page
      provideHttpClient(withInterceptors(preview ? [authInterceptor, preview.backend] : [authInterceptor])),
      provideAppInitializer(() => {
        const i18n = inject(I18n);
        const shop = inject(ShopStore);
        const auth = inject(AuthService);
        // The design is on the page before its first frame is drawn: a shop's look never comes in after its plans.
        inject(Look).applyDesign();
        // The shop loads beside the app's start, not before it: the pages show their own shapes meanwhile.
        void shop.load();
        void auth.restore();
        // The language's words do come first: a page must not show in English and then change.
        const previewer = preview ? inject(preview.service) : null;
        return i18n.start().then(() => previewer?.start());
      }),
    ],
  };
}
