import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { SupportStore } from '../../core/support/support-store';

/** The shop's own support address, for who would rather write there, or can't sign in here. Nothing where the shop named none. */
@Component({
  selector: 'shop-support-elsewhere',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (support.address(); as address) {
      <a [class]="'button button--' + look()" [href]="address" target="_blank" rel="noopener noreferrer">{{ 'support.elsewhere' | t }}</a>
    }
  `,
})
export class SupportElsewhere {
  readonly look = input<'primary' | 'quiet'>('quiet');
  protected readonly support = inject(SupportStore);
}
