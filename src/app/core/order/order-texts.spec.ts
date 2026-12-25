import { Product } from '../api/models';
import { localized } from '../i18n/languages';
import { Order, Subscription } from '../api/models';
import { codeLine, orderProductName, statusLabel } from './order-texts';

const product = (name: string, fa?: string): Product => ({
  productId: name,
  name,
  nameTranslations: fa ? { fa } : {},
  description: null,
  descriptionTranslations: {},
  canAutoRenew: true,
  terms: [],
});

const inPersian = (text: string, translations: Readonly<Record<string, string>> | null) => localized(text, translations, 'fa');

describe('orderProductName', () => {
  const shop = { products: [product('Premium', 'ویژه'), product('Family')] };

  it("takes the translation from the shop's product of that name", () => {
    expect(orderProductName({ productName: 'Premium' }, shop, inPersian)).toBe('ویژه');
  });

  it("shows the order's own name where the shop gives no translation", () => {
    expect(orderProductName({ productName: 'Family' }, shop, inPersian)).toBe('Family');
    expect(orderProductName({ productName: 'Old plan' }, shop, inPersian)).toBe('Old plan');
    expect(orderProductName({ productName: 'Premium' }, null, inPersian)).toBe('Premium');
  });

  it('does not guess between two products of one name', () => {
    const twins = { products: [product('Premium', 'ویژه'), product('Premium', 'طلایی')] };
    expect(orderProductName({ productName: 'Premium' }, twins, inPersian)).toBe('Premium');
  });
});

describe('statusLabel', () => {
  it('labels each state of an order', () => {
    expect(statusLabel('Delivered')).toEqual({ text: 'status.Delivered', tone: 'success' });
    expect(statusLabel('AwaitingPayment')).toEqual({ text: 'status.AwaitingPayment', tone: 'warning' });
    expect(statusLabel('Processing')).toEqual({ text: 'status.Processing', tone: 'brand' });
    expect(statusLabel('Canceled')).toEqual({ text: 'status.Canceled', tone: 'neutral' });
  });

  it('gives a state it does not know no label', () => {
    expect(statusLabel('Refunded')).toBeNull();
    expect(statusLabel('toString')).toBeNull();
  });
});

describe('codeLine', () => {
  const NOW = Date.parse('2026-12-19T12:00:00Z');
  const ENDS = '2027-01-10T12:00:00Z';
  const CHARGES = '2027-01-09T12:00:00Z';
  const subscription: Subscription = {
    status: 'Active',
    months: 1,
    paidUntilTime: ENDS,
    isCharging: false,
    nextChargeTime: CHARGES,
    nextPrice: 4,
    currency: 'USD',
    hasPaymentProblem: false,
  };
  const line = (order: Partial<Order>) =>
    codeLine({ status: 'Delivered', expirationTime: ENDS, openRenewalId: null, subscription: null, ...order }, NOW);

  it('says when a code renews, works until or ended', () => {
    expect(line({ subscription }).when).toEqual({ text: 'orders.renews_on', time: CHARGES });
    expect(line({}).when).toEqual({ text: 'orders.works_until', time: ENDS });
    expect(line({ subscription: { ...subscription, status: 'Canceled', nextChargeTime: null } }).when?.text).toBe('orders.works_until');
    expect(line({ expirationTime: '2026-12-01T12:00:00Z' })).toEqual({
      status: { text: 'status.ended', tone: 'neutral' },
      when: { text: 'orders.ended_on', time: '2026-12-01T12:00:00Z' },
    });
  });

  it('asks nothing of a customer whose app store charges for the next term', () => {
    const soon = '2026-12-20T12:00:00Z';
    expect(line({ expirationTime: soon }).status?.text).toBe('status.ends_soon');
    expect(line({ expirationTime: soon, store: 'GooglePlay' })).toEqual({
      status: { text: 'status.Delivered', tone: 'success' },
      when: { text: 'orders.works_until', time: soon },
    });
  });

  it('says what needs the customer, and what is under way', () => {
    const refused = line({ subscription: { ...subscription, hasPaymentProblem: true } });
    expect(refused).toEqual({
      status: { text: 'status.refused', tone: 'warning' },
      when: { text: 'orders.works_until', time: ENDS },
    });
    expect(line({ subscription: { ...subscription, isCharging: true, nextChargeTime: null } }).status?.text).toBe('status.renewing');
    expect(line({ openRenewalId: 'renewal' }).status?.text).toBe('status.renewing');
  });

  it('says of a code that does not renew by itself that it ends soon', () => {
    const soon = '2026-12-22T12:00:00Z';
    expect(line({ expirationTime: soon })).toEqual({
      status: { text: 'status.ends_soon', tone: 'warning' },
      when: { text: 'orders.works_until', time: soon },
    });
    const renewing = { ...subscription, paidUntilTime: soon, nextChargeTime: '2026-12-21T12:00:00Z' };
    expect(line({ expirationTime: soon, subscription: renewing }).status).toEqual(statusLabel('Delivered'));
  });

  it('says no end of a code whose time has not begun, nor of an order without a code', () => {
    expect(line({ expirationTime: null })).toEqual({ status: statusLabel('Delivered'), when: null });
    expect(line({ status: 'AwaitingPayment', expirationTime: null })).toEqual({ status: statusLabel('AwaitingPayment'), when: null });
  });
});
