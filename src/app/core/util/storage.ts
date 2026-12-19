/**
 * The browser's storage, safe to call where it is refused (a private window, a site with storage blocked): then
 * nothing is kept and nothing breaks.
 *
 * `session` goes with the tab: the sign-in lives there. `local` stays for the next visit: the language and the currency.
 */
type Kind = 'local' | 'session';

function storageOf(kind: Kind): Storage | null {
  try {
    return kind === 'local' ? localStorage : sessionStorage;
  } catch {
    return null;
  }
}

export function readStored(kind: Kind, key: string): string | null {
  try {
    return storageOf(kind)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Keeps a value; null removes it. */
export function store(kind: Kind, key: string, value: string | null): void {
  try {
    if (value === null) storageOf(kind)?.removeItem(key);
    else storageOf(kind)?.setItem(key, value);
  } catch {
    // refused or full: the choice lasts as long as the page
  }
}
