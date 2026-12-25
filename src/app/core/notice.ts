import { Injectable, signal } from '@angular/core';
import { WordKey } from './i18n/i18n';

/**
 * What is said at the top of the page until the next page opens: what went wrong outside any one page (the top bar's
 * sign-in), or a plain word, as that a step is not done in a preview.
 */
@Injectable({ providedIn: 'root' })
export class Notice {
  readonly problem = signal<WordKey | null>(null);
  readonly note = signal<WordKey | null>(null);
}
