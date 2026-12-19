import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18n, WordKey, WordParams } from './i18n';

/**
 * A text in the page's language: `{{ 'plans.choose' | t }}`, or with values, `{{ 'checkout.pay' | t: { price } }}`.
 * Not pure: the words change with the language while the key stays, and the view reads the words' signal through it.
 */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(key: WordKey, params?: WordParams): string {
    return this.i18n.t(key, params);
  }
}
