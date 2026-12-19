import { Order } from '../api/models';
import { readProblem } from '../api/problem';

export type WatchState =
  /** The first answer is not here yet. */
  | { readonly kind: 'loading' }
  /** Not paid yet, or paid and the code is being made: the watch asks again. */
  | { readonly kind: 'waiting'; readonly order: Order }
  /** Still not done after the wait's limit: the watch stopped asking, and `again()` starts it once more. */
  | { readonly kind: 'gave-up'; readonly order: Order }
  /** Delivered or canceled: nothing more will change. */
  | { readonly kind: 'done'; readonly order: Order }
  | { readonly kind: 'not-found' }
  /** The first read got no answer. */
  | { readonly kind: 'failed'; readonly error: unknown };

export interface WatchTimes {
  /** How long after an answer the next question goes out. */
  readonly everyMs: number;
  /** How long the watch goes on before it gives up. */
  readonly giveUpAfterMs: number;
}

export const WATCH_TIMES: WatchTimes = { everyMs: 2000, giveUpAfterMs: 3 * 60 * 1000 };

export const isSettled = (order: Order): boolean => order.status === 'Delivered' || order.status === 'Canceled';

/**
 * Waits for an order's payment and delivery: reads the order, and again a little after each answer, until it is
 * delivered or canceled. After three minutes it gives up, so a page left open does not ask for ever.
 */
export class OrderWatch {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private startedAt = 0;
  // a later start or a stop makes an answer still on its way count for nothing
  private run = 0;
  private current: WatchState = { kind: 'loading' };

  constructor(
    private readonly read: () => Promise<Order>,
    private readonly report: (state: WatchState) => void,
    private readonly times: WatchTimes = WATCH_TIMES,
  ) {}

  get state(): WatchState {
    return this.current;
  }

  /** Starts watching from the beginning: the page's first read, and its "Try again". */
  start(): void {
    this.begin({ kind: 'loading' });
  }

  /** Watches for the whole wait once more, with what is known kept on show: "Check again", and a return to the tab. */
  again(): void {
    const state = this.current;
    if (state.kind === 'gave-up' || state.kind === 'waiting') this.begin({ kind: 'waiting', order: state.order });
    else if (state.kind !== 'done') this.start();
  }

  stop(): void {
    this.run++;
    clearTimeout(this.timer);
  }

  private begin(state: WatchState): void {
    this.stop();
    this.startedAt = Date.now();
    this.set(state);
    void this.ask(this.run);
  }

  private async ask(run: number): Promise<void> {
    let next: WatchState;
    try {
      const order = await this.read();
      next = isSettled(order) ? { kind: 'done', order } : { kind: 'waiting', order };
    } catch (error) {
      const before = this.current;
      if (before.kind === 'waiting') {
        // one lost answer in the middle of a wait is no news: what was known stays, and the watch asks on
        next = before;
      } else {
        next = readProblem(error).code === 'order-not-found' ? { kind: 'not-found' } : { kind: 'failed', error };
      }
    }
    if (run !== this.run) return;

    if (next.kind === 'waiting') {
      if (Date.now() - this.startedAt >= this.times.giveUpAfterMs) next = { kind: 'gave-up', order: next.order };
      else this.timer = setTimeout(() => void this.ask(run), this.times.everyMs);
    }
    this.set(next);
  }

  private set(state: WatchState): void {
    this.current = state;
    this.report(state);
  }
}
