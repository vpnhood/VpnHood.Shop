import { readStored, store } from '../util/storage';

const KEY = 'shop.message.';

/**
 * What a customer typed and has not sent, kept in the tab: through a sign-in that has to be made again, a send that failed, and a
 * look at another page. It is kept by customer, so whoever else signs in here never meets it.
 */
export function readDraft(customerId: string, about: string): string {
  return readStored('session', `${KEY}${customerId}.${about}`) ?? '';
}

/** Keeps the text; an empty one is forgotten. */
export function keepDraft(customerId: string, about: string, text: string): void {
  store('session', `${KEY}${customerId}.${about}`, text === '' ? null : text);
}
