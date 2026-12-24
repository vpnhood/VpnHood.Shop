import { describe, expect, it } from 'vitest';
import { nextPaymentTime, renewalTerms } from './renewal';

const i18n = {
  money: (amount: number, currency: string) => `${amount.toFixed(2)} ${currency}`,
  months: (count: number) => `${count} months`,
  t: (key: string, params?: Readonly<Record<string, string | number>>) => `${key} ${JSON.stringify(params)}`,
};

describe('renewalTerms', () => {
  it('says the same price again where there is no offer', () => {
    const facts = { price: 5, currency: 'USD', steps: [{ price: 5, termCount: null }] };
    expect(renewalTerms(facts, 1, i18n)).toEqual({ rate: 'plans.rate_month {"price":"5.00 USD"}', offered: null });
    expect(renewalTerms(facts, 12, i18n)).toEqual({ rate: 'plans.rate {"price":"5.00 USD","duration":"12 months"}', offered: null });
  });

  it('says the price after an offer, and how many payments the offer has', () => {
    const steps = (termCount: number) => [
      { price: 2, termCount },
      { price: 5, termCount: null },
    ];
    expect(renewalTerms({ price: 2, currency: 'USD', steps: steps(1) }, 1, i18n)).toEqual({
      rate: 'plans.rate_month {"price":"5.00 USD"}',
      offered: 1,
    });
    expect(renewalTerms({ price: 2, currency: 'USD', steps: steps(3) }, 1, i18n).offered).toBe(3);
  });
});

describe('nextPaymentTime', () => {
  const day = (text: string) => new Date(`${text}T12:00:00`);
  it.each([
    ['2026-12-19', 1, '2027-01-18'],
    ['2026-12-19', 12, '2027-12-18'],
    ['2027-01-31', 1, '2027-02-27'],
    ['2027-03-01', 1, '2027-03-31'],
  ])('is a day before %s and %i months end', (now, months, next) => {
    expect(nextPaymentTime(months, null, day(now)).toDateString()).toBe(day(next).toDateString());
  });

  it.each([
    ['2026-12-27', '2027-12-26'],
    ['2026-12-01', '2027-12-18'],
  ])('counts more time for a code from its end on %s, or from now where that has passed', (codeEnds, next) => {
    expect(nextPaymentTime(12, day(codeEnds).toISOString(), day('2026-12-19')).toDateString()).toBe(day(next).toDateString());
  });
});
