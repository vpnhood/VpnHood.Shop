import english from '../../../dictionary/en.json';
import { Shop, Term, TermPrice } from '../../core/api/models';
import { formatMoney, formatMonths, formatNumber, formatPercent } from '../../core/format/format';
import { WordKey, WordParams } from '../../core/i18n/i18n';
import { localized } from '../../core/i18n/languages';
import { cardsAt, periodsOf, plansOf, rowsOf, soldElsewhere } from './plans-view';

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
      months: 1,
      duration: '1 month',
      featured: false,
      price: '$5.00',
      was: null,
      monthly: null,
      lead: null,
      promotion: null,
      saving: null,
      cheapest: false,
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

  /** A product whose lengths are told by their months, what each costs a month by the list, and what it costs a month today. */
  const lengths = (...terms: [months: number, listMonthly: number, monthlyPrice?: number][]) =>
    shop([
      {
        ...premium,
        terms: terms.map(([months, listMonthly, monthlyPrice = listMonthly]) =>
          term(`t${months}`, months, [price('USD', listMonthly * months, { price: monthlyPrice * months, monthlyPrice, months })]),
        ),
      },
    ]);

  it('says of a longer length how much less it costs a month than the shortest one, and never more than is true', () => {
    const savings = (...terms: Parameters<typeof lengths>) =>
      plansOf(lengths(...terms), 'USD', page())[0]?.terms.map((shown) => shown.saving);

    expect(savings([1, 5], [3, 4.5], [12, 2.8])).toEqual([null, 'Save 10%', 'Save 44%']);
    // 3.34 of 5 is 33.2% less: a third would be more than is true
    expect(savings([1, 5], [6, 3.34])).toEqual([null, 'Save 33%']);
    // nothing for a length that costs as much or more a month, nor for less than a whole per cent
    expect(savings([1, 5], [3, 5], [6, 5.5], [12, 4.96])).toEqual([null, null, null, null]);
    // the shortest length that the shop sells is the one that the others are held against, whatever its length
    expect(savings([3, 4], [12, 3])).toEqual([null, 'Save 25%']);
    expect(savings([1, 0], [12, 0])).toEqual([null, null]);
  });

  it('holds a saving to the list and to today, and says the smaller: an offer on either length leaves nothing standing that is not there', () => {
    const savings = (...terms: Parameters<typeof lengths>) =>
      plansOf(lengths(...terms), 'USD', page())[0]?.terms.map((shown) => shown.saving);

    // an offer on the long length: 3.50 a month by the list is 30% less, 2.80 today would be 44%
    expect(savings([1, 5], [12, 3.5, 2.8])).toEqual([null, 'Save 30%']);
    // an offer on the short length: today 3.50 is 12.5% less than its 4.00, though 30% less than the list's 5.00
    expect(savings([1, 5, 4], [12, 3.5])).toEqual([null, 'Save 12%']);
    // an offer that makes the short length the cheaper one a month leaves no saving at all
    expect(savings([1, 5, 3], [12, 3.5])).toEqual([null, null]);
  });

  it('works a saving out from what is paid, not from a price a month that was rounded for showing', () => {
    // a year for $97.21 is $8.1008 a month, which the API shows as $8.10: against $9.00 that is 9.99% less, and no 10%
    const year = price('USD', 97.21, { price: 97.21, monthlyPrice: 8.1, months: 12 });
    const month = price('USD', 10, { price: 9, monthlyPrice: 9, months: 1 });
    const [product] = plansOf(shop([{ ...premium, terms: [term('m', 1, [month]), term('y', 12, [year])] }]), 'USD', page());
    expect(product?.terms.map((shown) => shown.saving)).toEqual([null, 'Save 9%']);
  });

  it('tells the cheapest a month by what is paid too: two prices that only show alike are no tie', () => {
    const six = price('USD', 30, { price: 29.99, monthlyPrice: 5, months: 6 });
    const twelve = price('USD', 60, { price: 60.02, monthlyPrice: 5, months: 12 });
    const [product] = plansOf(shop([{ ...premium, terms: [term('s', 6, [six]), term('t', 12, [twelve])] }]), 'USD', page());
    expect(product?.terms.map((shown) => shown.cheapest)).toEqual([true, false]);
  });

  it('names the length that the savings are held against, where a length saves', () => {
    expect(plansOf(lengths([1, 5], [12, 3.5]), 'USD', page())[0]?.savingAgainst).toBe('1 month');
    expect(plansOf(lengths([3, 4], [12, 3]), 'USD', page())[0]?.savingAgainst).toBe('3 months');
    expect(plansOf(lengths([1, 5], [12, 5]), 'USD', page())[0]?.savingAgainst).toBeNull();
    expect(plansOf(lengths([12, 3]), 'USD', page())[0]?.savingAgainst).toBeNull();
  });

  it("writes a saving in the page's language", () => {
    const [product] = plansOf(lengths([1, 5], [12, 3.5]), 'USD', page('de'));
    expect(product?.terms[1]?.saving).toBe('Save 30\u00a0%');
  });

  it('says nothing of a saving or of the cheapest where a price does not say its months: a guess could turn a loss into a saving', () => {
    // one month for $10 with a month more of an offer's, which is $5 a month; a year for $96 is $8 a month, and no saving
    const month = price('USD', 10, { price: 10, monthlyPrice: 5 });
    const year = price('USD', 96, { price: 96, monthlyPrice: 8 });
    const sold = shop([{ ...premium, terms: [term('m', 1, [month]), term('y', 12, [year], { isFeatured: true })] }]);
    const [product] = plansOf(sold, 'USD', page());
    expect(product?.terms.map((shown) => [shown.saving, shown.cheapest])).toEqual([
      [null, false],
      [null, false],
    ]);
    expect(product?.savingAgainst).toBeNull();

    // with the months said, the year is seen to cost more a month, and the month is the cheaper one today; by the list it is not
    const told = shop([
      { ...premium, terms: [term('m', 1, [{ ...month, months: 2 }]), term('y', 12, [{ ...year, months: 12 }], { isFeatured: true })] },
    ]);
    expect(plansOf(told, 'USD', page())[0]?.terms.map((shown) => [shown.saving, shown.cheapest])).toEqual([
      [null, false],
      [null, false],
    ]);
  });

  it('knows the lengths that no other costs less a month than, today and by the list: "Best value" is true of them alone', () => {
    const cheapest = (...terms: Parameters<typeof lengths>) =>
      plansOf(lengths(...terms), 'USD', page())[0]?.terms.map((shown) => shown.cheapest);

    expect(cheapest([1, 5], [3, 4.5], [12, 2.8])).toEqual([false, false, true]);
    // An offer that makes a length the cheapest today does not make it the best value: by the list another one is, and
    // will be again once the offer is over. Neither is called the best then.
    expect(cheapest([1, 5, 2], [12, 3.5])).toEqual([false, false]);
    // the build's own sample: 12 months at an offer's $2.80 a month, beside 24 months at $3.00 with no offer
    expect(cheapest([1, 5], [12, 3.5, 2.8], [24, 3])).toEqual([false, false, false]);
    expect(cheapest([1, 5], [12, 3.5, 2.8], [24, 3.6])).toEqual([false, true, false]);
    expect(cheapest([1, 5], [12, 5])).toEqual([true, true]);
    // $3.30 over three months is no less a month than $1.10, whatever the division's last digit says
    expect(cheapest([1, 1.1], [3, 1.1])).toEqual([true, true]);
    expect(cheapest([12, 3])).toEqual([true]);
  });

  it('leads a card with the price a month only where the price says how many months it is for', () => {
    const sold = (months: number, facts: Partial<TermPrice>) =>
      plansOf(shop([{ ...premium, terms: [term('one', months, [price('USD', 42, facts)])] }]), 'USD', page())[0]?.terms[0]?.lead;

    expect(sold(12, { price: 33.6, monthlyPrice: 2.8, months: 12 })).toEqual({ monthly: '$2.80', paid: 'You pay $33.60 for 12 months' });
    // months that an offer adds are in the price's months, and said with what is paid
    expect(sold(12, { price: 33.6, monthlyPrice: 2.24, months: 15 })).toEqual({ monthly: '$2.24', paid: 'You pay $33.60 for 15 months' });
    // one month costs what it costs a month
    expect(sold(1, { price: 5, monthlyPrice: 5, months: 1 })).toEqual({ monthly: '$5.00', paid: null });
    // an API that does not say the months: the card leads with what is paid, as ever
    expect(sold(12, { price: 33.6, monthlyPrice: 2.8 })).toBeNull();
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

  it('leads with the least that a length costs a month, where the prices lead with that and say their months', () => {
    const known = (product: typeof premium) => ({
      ...product,
      terms: product.terms.map((sold) => ({ ...sold, prices: sold.prices.map((listed) => ({ ...listed, months: sold.months })) })),
    });
    const rows = rowsOf(shop([known(premium), known(family), known(travel), known(year)]), 'USD', page(), true);
    expect(rows.map((row) => [row.name, row.lead, row.detail, row.termId])).toEqual([
      ['Premium', 'From $2.80 a month', 'You pay $33.60 for 12 months', 'twelve'],
      ['Family', 'From $6.25 a month', 'You pay $150.00 for 24 months', 'f24'],
      // one month costs what it costs a month: its price says both
      ['Travel', '$4.00', '1 month', 'v1'],
      ['Year', '$3.00 a month', 'You pay $36.00 for 12 months', 'y12'],
    ]);
  });

  it('says the months that a price a month is over, with those an offer adds', () => {
    const offered = {
      ...year,
      terms: [
        term('y12', 12, [price('USD', 36, { monthlyPrice: 2.4, months: 15 })]),
        term('y24', 24, [price('USD', 60, { monthlyPrice: 2.5, months: 24 })]),
      ],
    };
    const [row] = rowsOf(shop([offered]), 'USD', page(), true);
    expect([row?.lead, row?.detail, row?.termId]).toEqual(['From $2.40 a month', 'You pay $36.00 for 15 months', 'y12']);
  });

  it('leads with what is paid where no price says its months, as a price a month says nothing without them', () => {
    const rows = rowsOf(shop([premium, year]), 'USD', page(), true);
    expect(rows.map((row) => [row.name, row.lead, row.detail])).toEqual([
      ['Premium', 'From $5.00', '1 month'],
      ['Year', '$36.00', '12 months'],
    ]);
  });
});

describe('soldElsewhere', () => {
  it('counts the products that have a price in another currency alone', () => {
    const euros = { ...premium, productId: 'euros', terms: [term('e1', 1, [price('EUR', 4)])] };
    const unpriced = { ...premium, productId: 'unpriced', terms: [term('n1', 1, [])] };
    // Premium has a price in both; a product without any price is sold nowhere, which is no other currency
    expect(soldElsewhere(shop([premium, euros, unpriced]), 'USD')).toBe(1);
    expect(soldElsewhere(shop([premium, euros, unpriced]), 'EUR')).toBe(0);
    expect(soldElsewhere(shop([premium]), 'GBP')).toBe(1);
    expect(soldElsewhere(shop([]), 'USD')).toBe(0);
  });
});

describe('a switch of lengths', () => {
  /** A product of lengths that are told by their months; a starred one is featured. A month costs $5, $4.50 from 3 months, $3.50 from 12. */
  const sold = (productId: string, ...lengths: (number | `${number}*`)[]) => ({
    ...premium,
    productId,
    name: productId,
    terms: lengths.map((length) => {
      const months = Number.parseInt(String(length), 10);
      const monthly = months >= 12 ? 3.5 : months > 1 ? 4.5 : 5;
      const prices = [price('USD', monthly * months, { monthlyPrice: monthly, months })];
      return term(`${productId}-${months}`, months, prices, { isFeatured: String(length).endsWith('*') });
    }),
  });
  const plans = (...products: ReturnType<typeof sold>[]) => plansOf(shop(products), 'USD', page());
  const months = (...products: ReturnType<typeof sold>[]) => periodsOf(plans(...products))?.periods.map((period) => period.months);

  it('offers the lengths that every product is sold for, the shortest first, in the words of the page', () => {
    expect(periodsOf(plans(sold('a', 1, 3, '12*'), sold('b', 1, '12*'), sold('c', 12, 1, 24)))?.periods).toEqual([
      { months: 1, duration: '1 month' },
      { months: 12, duration: '12 months' },
    ]);
  });

  it('is not there for one product, nor where the products share fewer than two lengths', () => {
    expect(periodsOf(plans(sold('a', 1, 12)))).toBeNull();
    expect(periodsOf(plans())).toBeNull();
    expect(months(sold('a', 1, 12), sold('b', 12, 24))).toBeUndefined();
    expect(months(sold('a', 1, 12), sold('b', 3, 6))).toBeUndefined();
    expect(months(sold('a', 1, 12), sold('b', 1, 12))).toEqual([1, 12]);
  });

  it('counts the lengths that have a price in the chosen currency alone', () => {
    const euro = sold('b', 1, 12);
    const onlyOneInEuro = {
      ...euro,
      terms: euro.terms.map((sale, index) => (index === 0 ? { ...sale, prices: [...sale.prices, price('EUR', 4)] } : sale)),
    };
    const both = { ...euro, productId: 'c', terms: euro.terms.map((sale) => ({ ...sale, prices: [...sale.prices, price('EUR', 4)] })) };
    expect(periodsOf(plansOf(shop([both, onlyOneInEuro]), 'EUR', page()))).toBeNull();
    expect(periodsOf(plansOf(shop([both, onlyOneInEuro]), 'USD', page()))?.periods.length).toBe(2);
  });

  it('starts at the length that most products feature, the shorter of two that as many do, and the shortest where none is', () => {
    const first = (...products: ReturnType<typeof sold>[]) => periodsOf(plans(...products))?.first;
    expect(first(sold('a', 1, 12, 24), sold('b', 1, 12, 24))).toBe(1);
    expect(first(sold('a', 1, '12*', 24), sold('b', 1, 12, 24))).toBe(12);
    expect(first(sold('a', 1, '12*', 24), sold('b', 1, 12, '24*'), sold('c', 1, 12, '24*'))).toBe(24);
    expect(first(sold('a', 1, '12*', 24), sold('b', 1, 12, '24*'))).toBe(12);
    // a featured length that the products do not share is no length of the switch
    expect(first(sold('a', 1, 12, '24*'), sold('b', 1, 12))).toBe(1);
  });

  it('shows each product at the chosen length, with that length’s own card', () => {
    const shown = cardsAt(plans(sold('a', 1, 3, '12*'), sold('b', 1, 12)), 12);
    expect(shown.cards.map((card) => [card.productId, card.term.termId, card.term.featured, card.term.price])).toEqual([
      ['a', 'a-12', true, '$42.00'],
      ['b', 'b-12', false, '$42.00'],
    ]);
    expect(cardsAt(plans(sold('a', 1, 12), sold('b', 1, 12)), 6).cards).toEqual([]);
  });

  it('says once what the savings are held against where that is one length, and in each card where it is not', () => {
    const same = cardsAt(plans(sold('a', 1, 12), sold('b', 1, 12)), 12);
    expect(same.cards.map((card) => card.term.saving)).toEqual(['Save 30%', 'Save 30%']);
    expect(same.savingAgainst).toBe('1 month');
    expect(same.cards.map((card) => card.savingAgainst)).toEqual([null, null]);

    // one product's shortest length is three months: its saving is against that, and each card says its own
    const mixed = cardsAt(plans(sold('a', 1, 12, 24), sold('b', 3, 12, 24)), 24);
    expect(mixed.savingAgainst).toBeNull();
    expect(mixed.cards.map((card) => card.term.saving)).toEqual(['Save 30%', 'Save 22%']);
    expect(mixed.cards.map((card) => card.savingAgainst)).toEqual(['1 month', '3 months']);

    // only one of them saves: what it is held against is the one length that is said, once
    const one = cardsAt(plans(sold('a', 1, 12, 24), sold('b', 12, 24)), 24);
    expect(one.cards.map((card) => card.term.saving)).toEqual(['Save 30%', null]);
    expect(one.savingAgainst).toBe('1 month');

    // nothing saves at the shortest length: nothing is said
    const shortest = cardsAt(plans(sold('a', 1, 12), sold('b', 1, 12)), 1);
    expect(shortest.savingAgainst).toBeNull();
    expect(shortest.cards.map((card) => card.savingAgainst)).toEqual([null, null]);
  });
});
