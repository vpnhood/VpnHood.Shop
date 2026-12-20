import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { initialsOf } from '../core/brand/brand';

/** The customer's picture, as their account at the sign-in service has it; their initials where there is none, or it does not load. */
@Component({
  selector: 'shop-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'avatar', 'aria-hidden': 'true' },
  template: `
    @if (shown(); as address) {
      <img class="avatar__picture" [src]="address" alt="" referrerpolicy="no-referrer" (error)="failed.set(address)" />
    } @else {
      {{ initials() }}
    }
  `,
})
export class Avatar {
  /** Their name, or their email address where the account has no name. */
  readonly name = input.required<string>();
  readonly picture = input.required<string | null>();

  protected readonly failed = signal<string | null>(null);
  protected readonly shown = computed(() => (this.picture() === this.failed() ? null : this.picture()));
  protected readonly initials = computed(() => initialsOf(this.name()));
}
