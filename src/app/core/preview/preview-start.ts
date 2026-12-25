import { HttpInterceptorFn } from '@angular/common/http';
import { Type } from '@angular/core';
import { ShopConfig } from '../config';
import { Design, readDesign } from '../design/design';
import { Preview } from './preview';
import { previewBackend } from './preview-backend';
import { PREVIEW_CONFIG, PreviewLink, readPreviewShop } from './preview-link';

/**
 * A preview as the app is started with it: where its calls seem to go, the design that it was opened with, its link to
 * the page that frames it, who answers its calls and who does what that page says.
 */
export interface OpenPreview {
  readonly config: ShopConfig;
  readonly design: Design;
  readonly link: PreviewLink;
  readonly backend: HttpInterceptorFn;
  readonly service: Type<Preview>;
}

/**
 * Says to the page that frames this one that it is there, and takes what to show. Null where nobody frames it, or nobody
 * says what to show: there is no shop here then.
 *
 * All of a preview's code is reached from here, and this file is loaded only where a page is a preview (main.ts): a
 * shop's customers never get it.
 */
export async function openPreview(view: Window, parents: readonly string[]): Promise<OpenPreview | null> {
  const link = new PreviewLink(view, parents);
  const open = await link.open();
  if (!open) return null;

  const base = view.document.baseURI;
  link.language = open.language;
  link.look = open.look;
  link.shop = await readPreviewShop(open.shop, open.sample, base).catch(() => null);
  return { config: PREVIEW_CONFIG(base), design: readDesign(open.design), link, backend: previewBackend, service: Preview };
}
