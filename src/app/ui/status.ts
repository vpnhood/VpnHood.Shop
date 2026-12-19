import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon, IconName } from './icon';

/**
 * A page that is one calm message: what happened, in a sentence, and what to do next. Its buttons go between the tags:
 *
 *   <shop-status icon="question" [title]="'not_found.title' | t" [text]="'not_found.text' | t">
 *     <a class="button button--primary" routerLink="/">…</a>
 *   </shop-status>
 */
@Component({
  selector: 'shop-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'status' },
  template: `
    <span [class]="'status__icon status__icon--' + tone()"><shop-icon [name]="icon()" /></span>
    <h1 class="status__title">{{ title() }}</h1>
    @if (text(); as words) {
      <p class="status__text">{{ words }}</p>
    }
    <div class="status__actions"><ng-content /></div>
  `,
})
export class Status {
  readonly icon = input.required<IconName>();
  readonly title = input.required<string>();
  readonly text = input<string>();
  readonly tone = input<'brand' | 'success' | 'warning' | 'neutral'>('brand');
}
