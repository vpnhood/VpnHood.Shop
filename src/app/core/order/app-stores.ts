/** An app store that sells the shop's codes in the shop's own app, and where its customer manages what they pay there. */
export interface AppStore {
  /** Its own name, the same in every language. */
  readonly name: string;
  readonly subscriptionsUrl: string;
}

const STORES: Readonly<Record<string, AppStore>> = {
  GooglePlay: { name: 'Google Play', subscriptionsUrl: 'https://play.google.com/store/account/subscriptions' },
  AppStore: { name: 'App Store', subscriptionsUrl: 'https://apps.apple.com/account/subscriptions' },
};

/** The store of an order; null for an order of the shop's own, and for a store that a later API adds. */
export function appStoreOf(order: { readonly store?: string | null }): AppStore | null {
  return order.store && Object.hasOwn(STORES, order.store) ? (STORES[order.store] as AppStore) : null;
}
