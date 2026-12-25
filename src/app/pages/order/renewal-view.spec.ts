import { describe, expect, it } from 'vitest';
import { Subscription } from '../../core/api/models';
import { renewalStage } from './renewal-view';

const NOW = Date.parse('2026-12-19T12:00:00Z');
const ENDS = '2027-01-10T12:00:00Z';

const subscription = (changes: Partial<Subscription> = {}): Subscription => ({
  status: 'Active',
  months: 1,
  paidUntilTime: ENDS,
  isCharging: false,
  nextChargeTime: '2027-01-09T12:00:00Z',
  nextPrice: 4,
  currency: 'USD',
  hasPaymentProblem: false,
  ...changes,
});

const stage = (value: Subscription | null, ends: string | null = ENDS, openRenewalId: string | null = null) =>
  renewalStage({ subscription: value, openRenewalId }, ends, NOW);

describe('renewalStage', () => {
  it('follows a renewal that goes on by itself', () => {
    expect(stage(subscription())).toBe('active');
    expect(stage(subscription({ isCharging: true, nextChargeTime: null }))).toBe('charging');
    expect(stage(subscription({ hasPaymentProblem: true }))).toBe('problem');
  });

  it('tells one that was turned off while its code works, and then how to go on', () => {
    expect(stage(subscription({ status: 'Canceled', nextChargeTime: null }))).toBe('canceled');
    expect(stage(subscription({ status: 'Canceled', isCharging: true, nextChargeTime: null }))).toBe('last');
    expect(stage(subscription({ status: 'Canceled', paidUntilTime: '2026-12-01T12:00:00Z' }), '2026-12-01T12:00:00Z')).toBe('by-hand');
    expect(stage(subscription({ status: 'Ended' }))).toBe('by-hand');
  });

  it('offers more time by hand for a code with an end alone', () => {
    expect(stage(null)).toBe('by-hand');
    expect(stage(null, null)).toBeNull();
  });

  it('tells that the next term is due in the last seven days of a code that does not renew by itself', () => {
    expect(stage(null, '2026-12-26T12:00:00Z')).toBe('due');
    expect(stage(null, '2026-12-26T12:00:01Z')).toBe('by-hand');
    expect(stage(subscription({ status: 'Ended' }), '2026-12-20T12:00:00Z')).toBe('due');
    expect(stage(subscription(), '2026-12-20T12:00:00Z')).toBe('active');
    expect(stage(null, '2026-12-19T12:00:00Z')).toBe('by-hand');
  });

  it('leaves what an app store charges for to that store, however near its end is', () => {
    for (const store of ['GooglePlay', 'AppStore'])
      expect(renewalStage({ subscription: null, openRenewalId: null, store }, '2026-12-20T12:00:00Z', NOW)).toBe('at-store');
    expect(renewalStage({ subscription: null, openRenewalId: null, store: null }, ENDS, NOW)).toBe('by-hand');
  });

  it('leads to a renewal that was begun by hand', () => {
    expect(stage(null, ENDS, 'renewal')).toBe('waiting');
    expect(stage(subscription({ hasPaymentProblem: true }), ENDS, 'renewal')).toBe('waiting');
    expect(stage(subscription(), ENDS, 'renewal')).toBe('active');
  });
});
