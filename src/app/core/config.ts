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

export async function loadShopConfig(): Promise<ShopConfig | null> {
  try {
    const response = await fetch(new URL(CONFIG_FILE, document.baseURI));
    if (!response.ok) throw new Error(`${CONFIG_FILE} answered ${response.status}`);
    const config = parseShopConfig(await response.json(), document.baseURI);
    if (!config) throw new Error(`${CONFIG_FILE} needs "apiUrl" and "shopId"`);
    return config;
  } catch (error) {
    // for whoever hosts the shop: the visitor sees the page that offers "Try again"
    console.error('The shop cannot start without its configuration.', error);
    return null;
  }
}
