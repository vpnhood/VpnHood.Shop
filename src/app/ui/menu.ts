import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, signal, viewChild } from '@angular/core';

let nextId = 0;

/**
 * A button that opens a small menu under it:
 *
 *   <shop-menu [label]="'nav.language' | t">
 *     <span menuTrigger>…what the button shows…</span>
 *     <button type="button" role="menuitem" class="menu__item" (click)="…">…</button>
 *   </shop-menu>
 *
 * The keys are a menu's own: the arrows move between the entries, Escape closes it and gives the button the focus
 * back, Tab closes it and moves on.
 */
@Component({
  selector: 'shop-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'menu',
    '(document:pointerdown)': 'onPointerDown($event)',
    '(focusout)': 'onFocusOut($event)',
  },
  template: `
    <button
      #trigger
      type="button"
      class="menu__trigger"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? panelId : null"
      [attr.aria-label]="label()"
      (click)="toggle()"
      (keydown)="onTriggerKey($event)"
    >
      <ng-content select="[menuTrigger]" />
    </button>
    @if (open()) {
      <div
        #panel
        class="menu__panel"
        role="menu"
        tabindex="-1"
        [id]="panelId"
        [attr.aria-label]="label()"
        (keydown)="onPanelKey($event)"
        (click)="close(true)"
      >
        <ng-content />
      </div>
    }
  `,
})
export class Menu {
  /** What the button is for, for a screen reader: it holds any words the button shows. */
  readonly label = input.required<string>();

  protected readonly open = signal(false);
  protected readonly panelId = `shop-menu-${++nextId}`;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected toggle(): void {
    if (this.open()) this.close(true);
    else this.show();
  }

  protected close(focusTrigger: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (focusTrigger) this.trigger().nativeElement.focus();
  }

  protected onTriggerKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.show(event.key === 'ArrowUp' ? 'last' : 'first');
    }
  }

  protected onPanelKey(event: KeyboardEvent): void {
    const items = this.items();
    const at = items.indexOf(event.target as HTMLElement);
    let to: number;
    switch (event.key) {
      case 'ArrowDown':
        to = (at + 1) % items.length;
        break;
      case 'ArrowUp':
        to = (at - 1 + items.length) % items.length;
        break;
      case 'Home':
        to = 0;
        break;
      case 'End':
        to = items.length - 1;
        break;
      case 'Escape':
        event.preventDefault();
        this.close(true);
        return;
      case 'Tab':
        this.close(false);
        return;
      default:
        return;
    }
    event.preventDefault();
    items[to]?.focus();
  }

  protected onPointerDown(event: Event): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.close(false);
  }

  protected onFocusOut(event: FocusEvent): void {
    // focus that goes nowhere (a tap on the page) is the pointer's business, above
    if (event.relatedTarget && !this.host.nativeElement.contains(event.relatedTarget as Node)) this.close(false);
  }

  private show(focus: 'first' | 'last' = 'first'): void {
    this.open.set(true);
    // once the panel is on the page: the chosen entry takes the focus, else the first
    afterNextRender(
      () => {
        const items = this.items();
        const chosen = items.find((item) => item.getAttribute('aria-checked') === 'true');
        (focus === 'last' ? items.at(-1) : (chosen ?? items[0]))?.focus();
      },
      { injector: this.injector },
    );
  }

  private items(): HTMLElement[] {
    return Array.from(this.panel()?.nativeElement.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
  }
}
