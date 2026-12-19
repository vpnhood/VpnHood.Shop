import { Order, OrderStatus, Shop } from '../api/models';
import { WordKey } from '../i18n/i18n';

const STATUS_TEXT: Readonly<Record<OrderStatus, WordKey>> = {
  AwaitingPayment: 'status.AwaitingPayment',
  Processing: 'status.Processing',
  Delivered: 'status.Delivered',
  Canceled: 'status.Canceled',
};

const STATUS_TONE: Readonly<Record<OrderStatus, 'success' | 'warning' | 'brand' | 'neutral'>> = {
  AwaitingPayment: 'warning',
  Processing: 'brand',
  Delivered: 'success',
  Canceled: 'neutral',
};

/** An order's status as a short label; null for a status a later API adds, which is then not labelled at all. */
export function statusLabel(status: string): { readonly text: WordKey; readonly tone: string } | null {
  if (!Object.hasOwn(STATUS_TEXT, status)) return null;
  const known = status as OrderStatus;
  return { text: STATUS_TEXT[known], tone: STATUS_TONE[known] };
}

/**
 * The name of what an order bought, in the page's language. An order carries the product's name in one language
 * only, so the translation is taken from the shop's product of that name, where the shop still has exactly one.
 */
export function orderProductName(
  order: Pick<Order, 'productName'>,
  shop: Pick<Shop, 'products'> | null,
  pick: (text: string, translations: Readonly<Record<string, string>> | null) => string,
): string {
  const same = shop?.products.filter((product) => product.name === order.productName) ?? [];
  const product = same.length === 1 ? same[0] : undefined;
  return product ? pick(product.name, product.nameTranslations) : order.productName;
}
