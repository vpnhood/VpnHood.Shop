import { Product } from '../api/models';
import { localized } from '../i18n/languages';
import { orderProductName, statusLabel } from './order-texts';

const product = (name: string, fa?: string): Product => ({
  productId: name,
  name,
  nameTranslations: fa ? { fa } : {},
  description: null,
  descriptionTranslations: {},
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
