import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { loadShopConfig } from './app/core/config';

// The configuration is read before the app starts, from a file beside the page: one build serves any shop.
loadShopConfig()
  .then((config) => bootstrapApplication(App, appConfig(config)))
  .catch((error: unknown) => console.error(error));
