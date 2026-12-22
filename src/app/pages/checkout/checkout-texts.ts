import { CodeOutcome } from '../../core/api/models';
import { ApiProblem } from '../../core/api/problem';
import { WordKey } from '../../core/i18n/i18n';

/** What became of a promotion code: the API's outcome, or no answer at all. */
export type CodeResult = CodeOutcome | 'failed';

const OUTCOMES: Readonly<Record<string, WordKey>> = {
  Applied: 'promo.Applied',
  Unknown: 'promo.Unknown',
  NotStarted: 'promo.NotStarted',
  Ended: 'promo.Ended',
  UsedUp: 'promo.UsedUp',
  NotForThisPurchase: 'promo.NotForThisPurchase',
  NotForThisBuyer: 'promo.NotForThisBuyer',
  NotBetter: 'promo.NotBetter',
  failed: 'promo.failed',
};

/** The page's own words for what became of a code. An outcome a later API adds says that the code can't be used. */
export function outcomeText(result: string): WordKey {
  return Object.hasOwn(OUTCOMES, result) ? (OUTCOMES[result] as WordKey) : 'promo.other';
}

const REFUSALS: Readonly<Record<string, WordKey>> = {
  'order-price-changed': 'refusal.price_changed',
  'order-not-offered': 'refusal.not_offered',
  'term-not-found': 'refusal.not_offered',
  'order-not-available': 'refusal.not_available',
  'order-too-many': 'refusal.too_many',
  'customer-payment-off': 'refusal.payment_off',
  'order-return-url-invalid': 'refusal.not_set_up',
  'price-not-found': 'refusal.no_price',
  'order-renewals-unavailable': 'refusal.renewals_unavailable',
  'order-code-not-started': 'refusal.not_started',
  'order-paid-ahead': 'refusal.paid_ahead',
  'order-renews-already': 'refusal.renews_already',
  'order-code-off': 'refusal.code_off',
  'sale-still-running': 'refusal.renewing',
  'order-not-found': 'refusal.no_such_code',
};

/** The page's own words for a refused order or price; never the API's English. */
export function refusalText(problem: ApiProblem): WordKey {
  if (problem.status === 0) return 'refusal.network';
  return problem.code && Object.hasOwn(REFUSALS, problem.code) ? (REFUSALS[problem.code] as WordKey) : 'refusal.other';
}
