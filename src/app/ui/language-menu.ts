import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { LANGUAGES } from '../core/i18n/languages';
import { TranslatePipe } from '../core/i18n/t.pipe';
import { Icon } from './icon';
import { Menu } from './menu';

/** The page's language, each named in its own script. The customer's choice is kept for their next visit. */
@Component({
  selector: 'shop-language-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, Menu, TranslatePipe],
  host: { class: 'language-menu' },
  template: `
    <shop-menu [label]="('nav.language' | t) + ': ' + i18n.language().name">
      <span menuTrigger class="language-menu__trigger">
        <shop-icon name="translate" />
        <bdi class="language-menu__name" [attr.lang]="i18n.language().code">{{ i18n.language().name }}</bdi>
      </span>
      @for (language of languages; track language.code) {
        <button
          type="button"
          role="menuitemradio"
          class="menu__item"
          [attr.aria-checked]="language.code === i18n.language().code"
          [attr.lang]="language.code"
          (click)="choose(language.code)"
        >
          <bdi>{{ language.name }}</bdi>
          @if (language.code === i18n.language().code) {
            <shop-icon name="check" />
          }
        </button>
      }
    </shop-menu>
  `,
})
export class LanguageMenu {
  protected readonly i18n = inject(I18n);
  protected readonly languages = LANGUAGES;

  protected choose(code: string): void {
    void this.i18n.use(code, true);
  }
}
