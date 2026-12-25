import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { loadStartFile } from './app/core/config';
import { DEFAULT_DESIGN } from './app/core/design/design';
import { loadShopDesign } from './app/core/design/design-store';

/**
 * The configuration and the design are read before the app starts: one build serves any shop, in that shop's own look.
 * A preview takes both from the page that frames it instead.
 */
async function start(): Promise<void> {
  // both at once: a design is a second file only where the page did not carry it
  const [file, design] = await Promise.all([loadStartFile(), loadShopDesign()]);
  if (!file.preview) {
    await bootstrapApplication(App, appConfig(file.config, design));
    return;
  }

  // a preview's code comes only where a page is one: no customer of a shop loads it
  const { openPreview } = await import('./app/core/preview/preview-start');
  const preview = await openPreview(window, file.preview.parents);
  // nobody frames the page, or nobody said what to show: there is no shop here
  await bootstrapApplication(App, preview ? appConfig(preview.config, preview.design, preview) : appConfig(null, DEFAULT_DESIGN));
}

start().catch((error: unknown) => console.error(error));
