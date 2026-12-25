import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { loadStartFile } from './app/core/config';
import { DEFAULT_DESIGN, readDesign } from './app/core/design/design';
import { loadShopDesign } from './app/core/design/design-store';
import { PREVIEW_CONFIG, PreviewLink, readPreviewShop } from './app/core/preview/preview-link';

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

  const link = new PreviewLink(window, file.preview.parents);
  const open = await link.open();
  if (!open) {
    // nobody frames the page, or nobody said what to show: there is no shop here
    await bootstrapApplication(App, appConfig(null, DEFAULT_DESIGN));
    return;
  }
  link.language = open.language;
  link.look = open.look;
  link.shop = await readPreviewShop(open.shop, open.sample, document.baseURI).catch(() => null);
  await bootstrapApplication(App, appConfig(PREVIEW_CONFIG(document.baseURI), readDesign(open.design), link));
}

start().catch((error: unknown) => console.error(error));
