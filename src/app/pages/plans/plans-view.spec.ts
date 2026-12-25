import english from '../../../dictionary/en.json';
import { Shop, Term, TermPrice } from '../../core/api/models';
import { formatMoney, formatMonths, formatNumber, formatPercent } from '../../core/format/format';
import { WordKey, WordParams } from '../../core/i18n/i18n';
import { localized } from '../../core/i18n/languages';
import { plansOf, rowsOf } from './plans-view';

/** The page's formats, in a language. */
const page = (language = 'en') => ({
  money: (amount: number, currency: string) => formatMoney(amount, currency, language),
  months: (count: number) => formatMonths(count, language),
  number: (value: number) => formatNumber(value, language),
  percent: (value: number) => formatPercent(value, language),
  t: (key: WordKey, params: WordParams = {}) => english[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name])),
  pick: (text: string, translations: Readonly<Record<string, string>> | null | undefined) => localized(text, translations, language),
});

const price = (currency: string, listPrice: number, facts: Partial<TermPrice> = {}): TermPrice => ({
  currency,
  listPrice,
  price: listPrice,
  monthlyPrice: listPrice,
  steps: [{ price: facts.price ?? listPrice, termCount: null }],
  promotionLabel: null,
  promotionLabelTranslations: {},
  priorPrice: null,
  ...facts,
});

const term = (termId: string, months: number, prices: TermPrice[], facts: Partial<Term> = {}): Term => ({
  termId,
  months,
  isFeatured: false,
  prices,
  ...facts,
});

const shop = (products: Shop['products']): Shop => ({
  shopId: 'shop',
  name: 'Falcon VPN',
  color: null,
  iconUrl: null,
  darkIconUrl: null,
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
  canAutoRenew: true,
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
      price: '$5.00',
      was: null,
      monthly: null,
      promotion: null,
      saving: null,
      after: null,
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

  it('says on a card what follows an offer, where a code can renew, and nothing where its price stays', () => {
    const offer = (listPrice: number, offered: number, termCount: number) =>
      price('USD', listPrice, {
        price: offered,
        steps: [
          { price: offered, termCount },
          { price: listPrice, termCount: null },
        ],
      });
    const offered = {
      ...premium,
      terms: [
        term('month', 1, [price('USD', 4)]),
        term('quarter', 3, [offer(12, 6, 1)]),
        term('half-year', 6, [offer(20, 10, 1)]),
        term('year', 12, [offer(40, 30, 2)]),
      ],
    };
    const [product] = plansOf(shop([offered]), 'USD', page());
    expect(product?.payOnce).toBe(false);
    expect(product?.terms.map((t) => t.after)).toEqual([
      null,
      'Then $12.00 every 3 months.',
      'Then $20.00 every 6 months.',
      '2 terms at this price, then $40.00 every 12 months.',
    ]);
  });

  it('says of a product that never renews by itself that it is paid once, and nothing of later', () => {
    const [product] = plansOf(shop([{ ...premium, canAutoRenew: false }]), 'USD', page());
    expect(product?.payOnce).toBe(true);
    expect(product?.terms.every((t) => t.after === null)).toBe(true);
  });

  it('shows the one product that renews a code', () => {
    const family = { ...premium, productId: 'family', name: 'Family' };
    const ids = (productId?: string) => plansOf(shop([premium, family]), 'USD', page(), productId).map((p) => p.productId);
    expect(ids('family')).toEqual(['family']);
    expect(ids()).toEqual(['premium', 'family']);
    expect(ids('sold-no-more')).toEqual([]);
  });

  it('says of a longer length how much less it costs a month than the shortest one, and never more than is true', () => {
    const lengths = (...terms: [number, number][]) =>
      shop([{ ...premium, terms: terms.map(([months, monthlyPrice]) => term(`t${months}`, months, [price('USD', 0, { monthlyPrice })])) }]);
    const savings = (...terms: [number, number][]) => plansOf(lengths(...terms), 'USD', page())[0]?.terms.map((shown) => shown.saving);

    expect(savings([1, 5], [3, 4.5], [12, 2.8])).toEqual([null, 'Save 10%', 'Save 44%']);
    // 3.34 of 5 is 33.2% less: a third would be more than is true
    expect(savings([1, 5], [6, 3.34])).toEqual([null, 'Save 33%']);
    // nothing for a length that costs as much or more a month, nor for less than a whole per cent
    expect(savings([1, 5], [3, 5], [6, 5.5], [12, 4.96])).toEqual([null, null, null, null]);
    // the shortest length that the shop sells is the one that the others are held against, whatever its length
    expect(savings([3, 4], [12, 3])).toEqual([null, 'Save 25%']);
    expect(savings([1, 0], [12, 0])).toEqual([null, null]);
  });

  it("writes a saving in the page's language", () => {
    const [product] = plansOf(shop([premium]), 'USD', page('de'));
    expect(product?.terms[1]?.saving).toBe('Save 44\u00a0%');
  });

  it("shows the API's texts and the formats in the page's language", () => {
    const [product] = plansOf(shop([premium]), 'USD', page('fa'));
    expect(product?.name).toBe('ویژه');
    // a text without a translation stays as it is
    expect(product?.description).toBe('Every server, on up to 5 devices.');
    expect(product?.terms[1]).toMatchObject({ duration: '۱۲ ماه', promotion: 'آغاز' });
  });
});

describe('rowsOf', () => {
  const family = {
    ...premium,
    productId: 'family',
    name: 'Family',
    terms: [
      term('f1', 1, [price('USD', 9)]),
      term('f12', 12, [price('USD', 84, { monthlyPrice: 7 })]),
      term('f24', 24, [price('USD', 150, { monthlyPrice: 6.25 })]),
    ],
  };
  const travel = { ...premium, productId: 'travel', name: 'Travel', terms: [term('v1', 1, [price('USD', 4)])] };
  const year = { ...premium, productId: 'year', name: 'Year', terms: [term('y12', 12, [price('USD', 36, { monthlyPrice: 3 })])] };

  it('gives each product a line with the least that one of its lengths costs, and that length', () => {
    const rows = rowsOf(shop([premium, family, travel]), 'USD', page());
    expect(rows.map((row) => [row.name, row.lead, row.detail, row.single])).toEqual([
      ['Premium', 'From $5.00', '1 month', false],
      ['Family', 'From $9.00', '1 month', false],
      ['Travel', '$4.00', '1 month', true],
    ]);
  });

  it('leads with the least that a length costs a month, where the prices lead with that', () => {
    const rows = rowsOf(shop([premium, family, travel, year]), 'USD', page(), true);
    expect(rows.map((row) => [row.name, row.lead, row.detail, row.termId])).toEqual([
      ['Premium', 'From $2.80 a month', '12 months', 'twelve'],
      ['Family', 'From $6.25 a month', '24 months', 'f24'],
      // one month costs what it costs a month: its price says both
      ['Travel', '$4.00', '1 month', 'v1'],
      ['Year', '$3.00 a month', '12 months', 'y12'],
    ]);
  });
});
