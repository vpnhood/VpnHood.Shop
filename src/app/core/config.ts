import { InjectionToken } from '@angular/core';

/** What `shop.config.json` holds: the one file a shop's host edits. */
export interface ShopConfig {
  /** Where the customer API is, without a slash at its end. */
  readonly apiUrl: string;
  readonly shopId: string;
}

/** The page's configuration, read before the app starts; null when the file is missing or not right. */
export const SHOP_CONFIG = new InjectionToken<ShopConfig | null>('shop.config');

const CONFIG_FILE = 'shop.config.json';

/** Reads a configuration as the file holds it. `base` is the page's own address, for an API given as a path. */
export function parseShopConfig(value: unknown, base: string): ShopConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const { apiUrl, shopId } = value as Record<string, unknown>;
  if (typeof apiUrl !== 'string' || typeof shopId !== 'string' || shopId.trim() === '') return null;

  let url: URL;
  try {
    url = new URL(apiUrl, base);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  return { apiUrl: `${url.origin}${url.pathname}`.replace(/\/+$/, ''), shopId: shopId.trim() };
}

/**
 * A preview's configuration, in the place of a shop's: the pages that may frame this one and say what it shows, by
 * their origins. Only what serves a preview writes it; a shop's own file names no parent, and its host forbids every frame.
 */
export interface PreviewConfig {
  readonly parents: readonly string[];
}

export function parsePreviewConfig(value: unknown): PreviewConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const preview = (value as Record<string, unknown>)['preview'];
  if (typeof preview !== 'object' || preview === null) return null;
  const given = (preview as Record<string, unknown>)['parents'];
  if (!Array.isArray(given)) return null;

  const parents = given.flatMap((parent: unknown): string[] => {
    if (typeof parent !== 'string') return [];
    try {
      const url = new URL(parent);
      return url.protocol === 'https:' || url.protocol === 'http:' ? [url.origin] : [];
    } catch {
      return [];
    }
  });
  return parents.length > 0 ? { parents } : null;
}

/** What the file beside the page said: a shop to show, or a preview to be, or neither where it can't be read. */
export interface StartFile {
  readonly config: ShopConfig | null;
  readonly preview: PreviewConfig | null;
}

export async function loadStartFile(): Promise<StartFile> {
  try {
    const response = await fetch(new URL(CONFIG_FILE, document.baseURI));
    if (!response.ok) throw new Error(`${CONFIG_FILE} answered ${response.status}`);
    const file: unknown = await response.json();
    const preview = parsePreviewConfig(file);
    if (preview) return { config: null, preview };

    const config = parseShopConfig(file, document.baseURI);
    if (!config) throw new Error(`${CONFIG_FILE} needs "apiUrl" and "shopId"`);
    return { config, preview: null };
  } catch (error) {
    // for whoever hosts the shop: the visitor sees the page that offers "Try again"
    console.error('The shop cannot start without its configuration.', error);
    return { config: null, preview: null };
  }
}
