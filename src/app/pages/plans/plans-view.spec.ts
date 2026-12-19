import { Shop, Term, TermPrice } from '../../core/api/models';
import { formatMoney, formatMonths } from '../../core/format/format';
import { localized } from '../../core/i18n/languages';
import { plansOf } from './plans-view';

/** The page's formats, in a language. */
const page = (language = 'en') => ({
  money: (amount: number, currency: string) => formatMoney(amount, currency, language),
  months: (count: number) => formatMonths(count, language),
  pick: (text: string, translations: Readonly<Record<string, string>> | null | undefined) => localized(text, translations, language),
});

const price = (currency: string, listPrice: number, facts: Partial<TermPrice> = {}): TermPrice => ({
  currency,
  listPrice,
  price: listPrice,
  monthlyPrice: listPrice,
  promotionLabel: null,
  promotionLabelTranslations: {},
  priorPrice: null,
  ...facts,
});

const term = (termId: string, months: number, prices: TermPrice[], facts: Partial<Term> = {}): Term => ({
  termId,
  months,
  renews: false,
  isFeatured: false,
  prices,
  ...facts,
});

const shop = (products: Shop['products']): Shop => ({
  shopId: 'shop',
  name: 'Falcon VPN',
  color: null,
  iconUrl: null,
  currencies: ['USD', 'EUR'],
  signIn: { issuer: 'https://id.example.com/', clientId: 'shop', scope: 'shop' },
  termsOfUseUrl: null,
  privacyPolicyUrl: null,
  supportUrl: null,
  appUrl: null,
  products,
});

const premium = {
  productId: 'premium',
  name: 'Premium',
  nameTranslations: { fa: 'ویژه' },
  description: 'Every server, on up to 5 devices.',
  descriptionTranslations: {},
  terms: [
    term('one', 1, [price('USD', 5), price('EUR', 4.6)]),
    term(
      'twelve',
      12,
      [
        price('USD', 42, {
          price: 33.6,
          monthlyPrice: 2.8,
          promotionLabel: 'Launch: 20% off',
          promotionLabelTranslations: { fa: 'آغاز' },
          priorPrice: 42,
        }),
      ],
      { isFeatured: true },
    ),
  ],
};

describe('plansOf', () => {
  it('shows a term with its price, and a long one with its price a month', () => {
    const [product] = plansOf(shop([premium]), 'USD', page());
    expect(product?.name).toBe('Premium');
    expect(product?.description).toBe('Every server, on up to 5 devices.');
    expect(product?.terms[0]).toEqual({
      termId: 'one',
      duration: '1 month',
      featured: false,
      renews: false,
      price: '$5.00',
      was: null,
      monthly: null,
      promotion: null,
      strong: false,
    });
    expect(product?.terms[1]).toMatchObject({ duration: '12 months', price: '$33.60', monthly: '$2.80' });
  });

  it("shows a reduction with the promotion's own words and the price it is shown against", () => {
    const featured = plansOf(shop([premium]), 'USD', page())[0]?.terms[1];
    expect(featured).toMatchObject({ featured: true, was: '$42.00', promotion: 'Launch: 20% off', strong: true });
  });

  it('shows only the terms that have a price in the chosen currency', () => {
    const [product] = plansOf(shop([premium]), 'EUR', page());
    expect(product?.terms.map((t) => t.termId)).toEqual(['one']);
    expect(product?.terms[0]?.price).toBe('€4.60');
  });

  it('leaves out a product without a term in the currency', () => {
    const family = { ...premium, productId: 'family', name: 'Family', terms: [term('f1', 1, [price('USD', 9)])] };
    expect(plansOf(shop([premium, family]), 'EUR', page()).map((p) => p.productId)).toEqual(['premium']);
    expect(plansOf(shop([premium, family]), 'GBP', page())).toEqual([]);
  });

  it('fills the button of the featured term alone, or of every term where none is featured', () => {
    const [product] = plansOf(shop([premium]), 'USD', page());
    expect(product?.terms.map((t) => t.strong)).toEqual([false, true]);
    // in EUR the featured term has no price: the term that is left has the filled button
    expect(plansOf(shop([premium]), 'EUR', page())[0]?.terms.map((t) => t.strong)).toEqual([true]);
  });

  it('says once that nothing renews, unless a term does', () => {
    expect(plansOf(shop([premium]), 'USD', page())[0]?.payOnce).toBe(true);
    const renewing = { ...premium, terms: [term('r', 1, [price('USD', 5)], { renews: true }), ...premium.terms] };
    const [product] = plansOf(shop([renewing]), 'USD', page());
    expect(product?.payOnce).toBe(false);
    expect(product?.terms[0]?.renews).toBe(true);
  });

  it("shows the API's texts and the formats in the page's language", () => {
    const [product] = plansOf(shop([premium]), 'USD', page('fa'));
    expect(product?.name).toBe('ویژه');
    // a text without a translation stays as it is
    expect(product?.description).toBe('Every server, on up to 5 devices.');
    expect(product?.terms[1]).toMatchObject({ duration: '۱۲ ماه', promotion: 'آغاز' });
  });
});
