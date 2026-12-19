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
import { I18n } from './core/i18n/i18n';
import { ShopStore } from './core/shop/shop-store';
import { ShopTitle } from './core/title';

/** The app for one shop: `config` is what `shop.config.json` held, null where it could not be read. */
export function appConfig(config: ShopConfig | null): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      { provide: SHOP_CONFIG, useValue: config },
      provideRouter(
        routes,
        // a route's parameters and its query reach the page as inputs
        withComponentInputBinding(),
        withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
        withPreloading(PreloadAllModules),
      ),
      { provide: TitleStrategy, useClass: ShopTitle },
      // HttpClient uses fetch, Angular's default
      provideHttpClient(withInterceptors([authInterceptor])),
      provideAppInitializer(() => {
        const i18n = inject(I18n);
        const shop = inject(ShopStore);
        const auth = inject(AuthService);
        // The shop loads beside the app's start, not before it: the pages show their own shapes meanwhile.
        void shop.load();
        void auth.restore();
        // The language's words do come first: a page must not show in English and then change.
        return i18n.start();
      }),
    ],
  };
}
