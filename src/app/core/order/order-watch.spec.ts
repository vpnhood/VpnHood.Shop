import { HttpErrorResponse } from '@angular/common/http';
import { Order, OrderStatus } from '../api/models';
import { OrderWatch, WATCH_TIMES, WatchState } from './order-watch';

const order = (status: OrderStatus): Order => ({
  orderId: '01a2',
  productId: 'premium',
  termId: 'month',
  productName: 'Premium',
  months: 1,
  renews: null,
  price: 4,
  currency: 'USD',
  status,
  createdTime: '2026-12-19T01:24:13Z',
  paidTime: null,
  invoice: null,
  expirationTime: null,
  paymentUrl: status === 'AwaitingPayment' ? 'https://pay.example.com/1' : null,
  renewedOrderId: null,
  openRenewalId: null,
  lastTermId: null,
  subscription: null,
});

const notFound = new HttpErrorResponse({ status: 404, error: { status: 404, code: 'order-not-found' } });
const noAnswer = new HttpErrorResponse({ status: 0 });

describe('OrderWatch', () => {
  // an answer is the order's status, or what the read fails with
  let answers: (OrderStatus | HttpErrorResponse)[];
  let reads: number;
  let states: WatchState[];
  let watch: OrderWatch;

  /** Lets time pass, with the answers that come in it. */
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const last = () => states.at(-1) as WatchState;

  beforeEach(() => {
    vi.useFakeTimers();
    answers = [];
    reads = 0;
    states = [];
    watch = new OrderWatch(
      async () => {
        reads++;
        // the last answer repeats: an order stays as it is until a test says otherwise
        const answer = answers.length > 1 ? answers.shift() : answers[0];
        if (typeof answer !== 'string') throw answer;
        return order(answer);
      },
      (state) => states.push(state),
    );
  });

  afterEach(() => {
    watch.stop();
    vi.useRealTimers();
  });

  it('asks at once, then again two seconds after each answer', async () => {
    answers = ['AwaitingPayment'];
    watch.start();
    expect(last().kind).toBe('loading');
    await pass(0);
    expect(reads).toBe(1);
    expect(last().kind).toBe('waiting');

    await pass(1999);
    expect(reads).toBe(1);
    await pass(1);
    expect(reads).toBe(2);
    await pass(2000);
    expect(reads).toBe(3);
  });

  it('follows the order from its payment to its code, and stops there', async () => {
    answers = ['AwaitingPayment', 'Processing', 'Delivered'];
    watch.start();
    await pass(0);
    expect(last()).toMatchObject({ kind: 'waiting', order: { status: 'AwaitingPayment' } });
    await pass(2000);
    expect(last()).toMatchObject({ kind: 'waiting', order: { status: 'Processing' } });
    await pass(2000);
    expect(last()).toMatchObject({ kind: 'done', order: { status: 'Delivered' } });

    await pass(60_000);
    expect(reads).toBe(3);
  });

  it('stops at a canceled order too', async () => {
    answers = ['Processing', 'Canceled'];
    watch.start();
    await pass(2000);
    expect(last()).toMatchObject({ kind: 'done', order: { status: 'Canceled' } });
    await pass(60_000);
    expect(reads).toBe(2);
  });

  it('asks only once for an order that is done already', async () => {
    answers = ['Delivered'];
    watch.start();
    await pass(10_000);
    expect(reads).toBe(1);
    expect(last().kind).toBe('done');
  });

  it('gives up after three minutes, and asks no more', async () => {
    answers = ['AwaitingPayment'];
    watch.start();
    await pass(WATCH_TIMES.giveUpAfterMs - 1000);
    expect(last().kind).toBe('waiting');

    await pass(2000);
    expect(last()).toMatchObject({ kind: 'gave-up', order: { status: 'AwaitingPayment' } });
    const asked = reads;
    await pass(60_000);
    expect(reads).toBe(asked);
  });

  it('looks again for the whole wait when asked to, with the order still on show', async () => {
    answers = ['Processing'];
    watch.start();
    await pass(WATCH_TIMES.giveUpAfterMs + 2000);
    expect(last().kind).toBe('gave-up');

    const asked = reads;
    watch.again();
    expect(last()).toMatchObject({ kind: 'waiting', order: { status: 'Processing' } });
    await pass(0);
    expect(reads).toBe(asked + 1);
    await pass(WATCH_TIMES.giveUpAfterMs - 1000);
    expect(last().kind).toBe('waiting');

    answers = ['Delivered'];
    await pass(2000);
    expect(last().kind).toBe('done');
  });

  it('says when the order is not there', async () => {
    answers = [notFound];
    watch.start();
    await pass(0);
    expect(last().kind).toBe('not-found');
    await pass(10_000);
    expect(reads).toBe(1);
  });

  it('says when the first read got no answer, and reads again when started again', async () => {
    answers = [noAnswer];
    watch.start();
    await pass(0);
    expect(last()).toMatchObject({ kind: 'failed', error: noAnswer });
    await pass(10_000);
    expect(reads).toBe(1);

    answers = ['Processing'];
    watch.start();
    expect(last().kind).toBe('loading');
    await pass(0);
    expect(last().kind).toBe('waiting');
  });

  it('takes one lost answer in the middle of a wait as no news', async () => {
    answers = ['Processing', noAnswer, 'Delivered'];
    watch.start();
    await pass(0);
    await pass(2000);
    expect(last()).toMatchObject({ kind: 'waiting', order: { status: 'Processing' } });
    await pass(2000);
    expect(last().kind).toBe('done');
  });

  it('counts an answer for nothing once it is stopped', async () => {
    answers = ['Processing'];
    watch.start();
    watch.stop();
    await pass(10_000);
    expect(states.map((state) => state.kind)).toEqual(['loading']);
    expect(reads).toBe(1);
  });
});
