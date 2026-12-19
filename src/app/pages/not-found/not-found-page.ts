import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { Status } from '../../ui/status';

/** An address that leads nowhere. */
@Component({
  selector: 'shop-not-found-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Status],
  host: { class: 'view' },
  template: `
    <shop-status icon="question" tone="neutral" [title]="'not_found.title' | t" [text]="'not_found.text' | t">
      <a class="button button--primary" routerLink="/">{{ 'app.see_plans' | t }}</a>
    </shop-status>
  `,
})
export class NotFoundPage {}
