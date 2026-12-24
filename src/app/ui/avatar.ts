import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { initialsOf } from '../core/brand/brand';

/** The customer, by their initials. */
@Component({
  selector: 'shop-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'avatar', 'aria-hidden': 'true' },
  template: '{{ initials() }}',
})
export class Avatar {
  /** Their name, or their email address where the shop has no name. */
  readonly name = input.required<string>();

  protected readonly initials = computed(() => initialsOf(this.name()));
}
