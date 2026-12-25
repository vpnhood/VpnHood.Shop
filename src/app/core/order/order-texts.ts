import { Order, OrderStatus, Shop } from '../api/models';
import { WordKey } from '../i18n/i18n';
import { isRenewalDue } from './renewal-due';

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

/** What a code's row says beside its name: its state, and when it renews or ends. */
export interface CodeLine {
  readonly status: { readonly text: WordKey; readonly tone: string } | null;
  /** Null where the order has no end to tell. */
  readonly when: { readonly text: WordKey; readonly time: string } | null;
}

/** A delivered order is a code: what matters of it is how it goes on. Any other order says where it stands. */
export function codeLine(
  order: Pick<Order, 'expirationTime' | 'openRenewalId' | 'status' | 'store' | 'subscription'>,
  now: number = Date.now(),
): CodeLine {
  const status = statusLabel(order.status);
  if (order.status !== 'Delivered') return { status, when: null };

  const renewal = order.subscription?.status === 'Active' ? order.subscription : null;
  const when = whenOf(order.expirationTime, renewal?.hasPaymentProblem ? null : (renewal?.nextChargeTime ?? null), now);
  if (order.openRenewalId || renewal?.isCharging) return { status: { text: 'status.renewing', tone: 'brand' }, when };
  if (renewal?.hasPaymentProblem) return { status: { text: 'status.refused', tone: 'warning' }, when };
  if (when?.text === 'orders.ended_on') return { status: { text: 'status.ended', tone: 'neutral' }, when };
  // an app store charges for its next term by itself, so its end asks nothing of the customer
  const isDue = !order.store && when?.text === 'orders.works_until' && isRenewalDue(when.time, now);
  return { status: isDue ? { text: 'status.ends_soon', tone: 'warning' } : status, when };
}

function whenOf(ends: string | null, renews: string | null, now: number): CodeLine['when'] {
  if (!ends) return null;
  if (new Date(ends).getTime() <= now) return { text: 'orders.ended_on', time: ends };
  return renews ? { text: 'orders.renews_on', time: renews } : { text: 'orders.works_until', time: ends };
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
  return product ? pick(product.name, product.nameTranslations) : pick(order.productName, null);
}
