import english from '../../../dictionary/en.json';
import { outcomeText, refusalText } from './checkout-texts';

describe('outcomeText', () => {
  it("has the page's own words for every outcome of a code", () => {
    for (const outcome of ['Applied', 'Unknown', 'NotStarted', 'Ended', 'UsedUp', 'NotForThisPurchase', 'NotForThisBuyer', 'NotBetter']) {
      expect(outcomeText(outcome)).toBe(`promo.${outcome}`);
      expect(english[outcomeText(outcome)]).toContain('{code}');
    }
  });

  it('says that a code could not be checked, and has words for an outcome it does not know', () => {
    expect(outcomeText('failed')).toBe('promo.failed');
    expect(outcomeText('SomethingNew')).toBe('promo.other');
  });
});

describe('refusalText', () => {
  it("has the page's own words for each refusal of an order", () => {
    expect(refusalText({ status: 409, code: 'order-price-changed' })).toBe('refusal.price_changed');
    expect(refusalText({ status: 409, code: 'order-not-offered' })).toBe('refusal.not_offered');
    expect(refusalText({ status: 503, code: 'order-not-available' })).toBe('refusal.not_available');
    expect(refusalText({ status: 404, code: 'price-not-found' })).toBe('refusal.no_price');
  });

  it("has words of its own for each refusal of a code's renewal", () => {
    const codes = [
      'order-renewals-unavailable',
      'order-code-not-started',
      'order-paid-ahead',
      'order-renews-already',
      'order-code-off',
      'sale-still-running',
      'order-not-found',
    ];
    const texts = codes.map((code) => refusalText({ status: 409, code }));
    expect(new Set(texts).size).toBe(codes.length);
    expect(texts).not.toContain('refusal.other');
  });

  it('tells no answer from an answer it does not know', () => {
    expect(refusalText({ status: 0, code: null })).toBe('refusal.network');
    expect(refusalText({ status: 500, code: null })).toBe('refusal.other');
    expect(refusalText({ status: 409, code: 'request-id-used' })).toBe('refusal.other');
  });

  it("says that nothing was charged wherever an order was refused for the shop's own reasons", () => {
    expect(english['refusal.not_available']).toContain('Nothing was charged');
    expect(english['refusal.other']).toContain('Nothing was charged');
  });
});
