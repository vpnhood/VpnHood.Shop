import one from '../../../design/samples/one.json';
import three from '../../../design/samples/three.json';
import twelve from '../../../design/samples/twelve.json';
import { Shop } from '../api/models';
import { quoteOf } from './preview-backend';

const shopOf = (sample: object): Shop =>
  ({
    shopId: 'preview',
    name: 'Falcon VPN',
    color: null,
    iconUrl: null,
    darkIconUrl: null,
    signIn: { issuer: 'https://id.example.com/', clientId: 'shop', scope: 'shop' },
    termsOfUseUrl: null,
    privacyPolicyUrl: null,
    supportUrl: null,
    appUrl: null,
    ...sample,
  }) as Shop;

describe('quoteOf', () => {
  const shop = shopOf(one);
  const year = shop.products[0]?.terms.find((term) => term.months === 12);

  it("is a term's price as the shop that is shown has it, with what the customer API adds to it", () => {
    const quote = quoteOf(shop, { termId: year?.termId ?? '', currency: 'USD' });
    expect(quote).toMatchObject({
      currency: 'USD',
      listPrice: 42,
      price: 33.6,
      months: 12,
      canAutoRenew: true,
      promotionId: null,
      codeOutcome: null,
      priorPrice: 42,
    });
    expect(quote?.steps).toEqual([
      { price: 33.6, termCount: 1 },
      { price: 42, termCount: null },
    ]);
  });

  it('knows no promotion code: the price stands as it is without one', () => {
    const quote = quoteOf(shop, { termId: year?.termId ?? '', currency: 'EUR', promotionCode: 'WELCOME' });
    expect(quote?.codeOutcome).toBeNull();
    expect(quote?.currency).toBe('EUR');
    expect(quote?.price).toBe(quoteOf(shop, { termId: year?.termId ?? '', currency: 'EUR' })?.price);
  });

  it('has no price for a term or a currency that the shop does not have, or for no shop', () => {
    expect(quoteOf(shop, { termId: 'nothing', currency: 'USD' })).toBeNull();
    expect(quoteOf(shop, { termId: year?.termId ?? '', currency: 'GBP' })).toBeNull();
    expect(quoteOf(null, { termId: year?.termId ?? '', currency: 'USD' })).toBeNull();
  });
});

describe("the build's samples", () => {
  const samples: Record<string, Shop> = { one: shopOf(one), three: shopOf(three), twelve: shopOf(twelve) };

  it('have 1, 3 and 12 products', () => {
    expect(Object.values(samples).map((sample) => sample.products.length)).toEqual([1, 3, 12]);
  });

  for (const [name, sample] of Object.entries(samples)) {
    it(`${name}: every product and term has an id of its own, and a price in each currency that adds up`, () => {
      const ids = sample.products.flatMap((product) => [product.productId, ...product.terms.map((term) => term.termId)]);
      expect(new Set(ids).size).toBe(ids.length);
      for (const product of sample.products) {
        expect(product.terms.length, product.name).toBeGreaterThan(0);
        for (const term of product.terms) {
          expect(term.prices.map((price) => price.currency)).toEqual(sample.currencies);
          for (const price of term.prices) {
            expect(price.price).toBeLessThanOrEqual(price.listPrice);
            expect(price.monthlyPrice).toBeCloseTo(price.price / term.months, 1);
            expect(price.steps[0]?.price).toBe(price.price);
          }
        }
      }
    });
  }
});
