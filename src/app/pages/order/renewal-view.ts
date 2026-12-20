import { Order } from '../../core/api/models';

/** Where a code's renewal stands, as its page shows it. */
export type RenewalStage =
  /** The next payment has its date. */
  | 'active'
  /** The next payment waits for the bank. */
  | 'charging'
  /** The payment method was refused: the customer has to do something. */
  | 'problem'
  /** Turned off, and the code still works. */
  | 'canceled'
  /** Turned off while a payment was under way. */
  | 'last'
  /** It does not renew by itself: more time is bought by hand. */
  | 'by-hand'
  /** More time was asked for by hand, and is not here yet. */
  | 'waiting';

/**
 * What there is to say of the renewal of a delivered order's code; null where there is nothing: a code whose time has not
 * begun has no end to add to.
 */
export function renewalStage(
  order: Pick<Order, 'openRenewalId' | 'subscription'>,
  ends: string | null,
  now: number = Date.now(),
): RenewalStage | null {
  const subscription = order.subscription;
  if (subscription?.status === 'Active') {
    if (subscription.isCharging) return 'charging';
    if (!subscription.hasPaymentProblem) return 'active';
    return order.openRenewalId ? 'waiting' : 'problem';
  }
  if (order.openRenewalId) return 'waiting';
  if (subscription?.status === 'Canceled') {
    if (subscription.isCharging) return 'last';
    if (new Date(subscription.paidUntilTime).getTime() > now) return 'canceled';
  }
  return ends ? 'by-hand' : null;
}
