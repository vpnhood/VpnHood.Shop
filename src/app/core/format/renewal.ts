import { PriceFacts } from '../api/models';
import { I18n } from '../i18n/i18n';

/** What follows the payment of today, for a term that renews. */
export interface RenewalTerms {
  /** "$5.00 a month", "$40.00 every 12 months": each payment, once an offer is over. */
  readonly rate: string;
  /** How many payments are at today's price before that: 1 where an offer is for the first only; null without an offer. */
  readonly offered: number | null;
}

export function renewalTerms(
  facts: Pick<PriceFacts, 'price' | 'currency' | 'steps'>,
  months: number,
  i18n: Pick<I18n, 'money' | 'months' | 't'>,
): RenewalTerms {
  const [today, later] = facts.steps;
  const price = i18n.money(later?.price ?? facts.price, facts.currency);

  // never 'plans.per_month', which tells what a longer plan works out to: a customer agrees to this one
  return {
    rate: months === 1 ? i18n.t('plans.rate_month', { price }) : i18n.t('plans.rate', { price, duration: i18n.months(months) }),
    offered: later ? (today?.termCount ?? 1) : null,
  };
}

/** When a code that is bought now is charged for again: a day before its time ends. */
export function nextPaymentTime(months: number, now: Date = new Date()): Date {
  const end = new Date(now);
  // a month after January 31 is February's last day, as the service counts it
  end.setDate(1);
  end.setMonth(end.getMonth() + months);
  const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
  end.setDate(Math.min(now.getDate(), lastDay) - 1);
  return end;
}
