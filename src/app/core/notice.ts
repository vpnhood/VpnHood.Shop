import { Injectable, signal } from '@angular/core';
import { WordKey } from './i18n/i18n';

/** What went wrong outside any one page (the top bar's sign-in): said at the top of the page until the next page opens. */
@Injectable({ providedIn: 'root' })
export class Notice {
  readonly problem = signal<WordKey | null>(null);
}
