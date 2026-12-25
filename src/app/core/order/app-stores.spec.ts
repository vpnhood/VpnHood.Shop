import { appStoreOf } from './app-stores';

describe('appStoreOf', () => {
  it("knows the stores that sell in a shop's app", () => {
    expect(appStoreOf({ store: 'GooglePlay' })?.name).toBe('Google Play');
    expect(appStoreOf({ store: 'AppStore' })?.name).toBe('App Store');
  });

  it("has none for an order of the shop's own, nor for a store that it doesn't know", () => {
    expect(appStoreOf({ store: null })).toBeNull();
    expect(appStoreOf({})).toBeNull();
    expect(appStoreOf({ store: 'SomethingNew' })).toBeNull();
    expect(appStoreOf({ store: 'toString' })).toBeNull();
  });
});
