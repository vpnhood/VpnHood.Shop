import { Order } from '../../core/api/models';
import { isRenewalDue } from '../../core/order/renewal-due';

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
  /** The same, and it ends in a few days: its next term is to be paid now. */
  | 'due'
  /** More time was asked for by hand, and is not here yet. */
  | 'waiting'
  /** An app store charges for it: it is renewed and canceled there. */
  | 'at-store';

/**
 * What there is to say of the renewal of a delivered order's code; null where there is nothing: a code whose time has not
 * begun has no end to add to.
 */
export function renewalStage(
  order: Pick<Order, 'openRenewalId' | 'store' | 'subscription'>,
  ends: string | null,
  now: number = Date.now(),
): RenewalStage | null {
  if (order.store) return 'at-store';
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
  if (!ends) return null;
  return isRenewalDue(ends, now) ? 'due' : 'by-hand';
}
