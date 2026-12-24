import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { Icon } from '../../ui/icon';
import { CommandView } from './download-view';
import { Device } from './visitor-device';

/** How long "Copied" stays on the button. */
const COPIED_MS = 2500;

/** A command that installs the app, to copy: for a router, the one of its processor. */
@Component({
  selector: 'shop-command-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Icon],
  host: { class: 'command' },
  template: `
    <p class="command__how">{{ (device() === 'router' ? 'download.router_how' : 'download.linux_how') | t }}</p>
    @if (commands().length > 1) {
      <div class="segmented command__choice" role="radiogroup" [attr.aria-label]="'download.router_kind' | t">
        @for (command of commands(); track command.choice) {
          <label class="segmented__option">
            <input
              class="segmented__input"
              type="radio"
              [name]="'command-' + device()"
              [checked]="$index === chosen()"
              (change)="choose($index)"
            />
            <span class="segmented__label">{{ command.choice }}</span>
          </label>
        }
      </div>
    }
    <!-- a long line: it scrolls on its own, for a keyboard too -->
    <pre class="command__text ltr" dir="ltr" tabindex="0" [attr.aria-label]="shown()?.choice"><code>{{ shown()?.command }}</code></pre>
    <button type="button" class="button button--primary button--wide" (click)="copy()">
      <shop-icon [name]="copied() ? 'check' : 'copy'" />
      {{ (copied() ? 'download.copied' : 'download.copy') | t }}
    </button>
    <p class="sr-only" role="status">{{ copied() ? ('download.copied' | t) : '' }}</p>
    @if (copyFailed()) {
      <p class="notice notice--warning command__failed" role="alert">
        <shop-icon name="info" />
        <span>{{ 'download.copy_failed' | t }}</span>
      </p>
    }
  `,
})
export class CommandCard {
  readonly device = input.required<Device>();
  readonly commands = input.required<readonly CommandView[]>();

  protected readonly chosen = signal(0);
  protected readonly shown = computed(() => this.commands()[this.chosen()]);
  protected readonly copied = signal(false);
  protected readonly copyFailed = signal(false);
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
  }

  protected choose(index: number): void {
    this.chosen.set(index);
    this.copied.set(false);
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shown()?.command ?? '');
    } catch {
      this.copyFailed.set(true);
      return;
    }

    this.copyFailed.set(false);
    this.copied.set(true);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), COPIED_MS);
  }
}
