import { InjectionToken } from '@angular/core';
import type { PreviewLink } from './preview-link';

/**
 * The preview's link to the page that frames it; null in a shop, which is none. It stands apart from the preview's own
 * code, which a shop's page never loads (preview-start.ts): what a shop's page asks is only whether it is one.
 */
export const SHOP_PREVIEW = new InjectionToken<PreviewLink | null>('shop.preview', { factory: () => null });
