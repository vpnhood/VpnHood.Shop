import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { Shop } from '../api/models';
import { BrandColors, LookMode, applyAccentColors, applyBarColors, applyBrandColors, applyBrandMark } from '../brand/brand';
import { DesignStore } from './design-store';

type Brand = Pick<Shop, 'name' | 'color' | 'iconUrl' | 'darkIconUrl'>;

/**
 * How the page looks: the design's choices on the page's root, where the styles read them; the brand's colours, made
 * to read on the design's surfaces; and the brand's mark on the browser's tab. Whether the page is light or dark is
 * decided here and nowhere else: the shop's own choice, else the visitor's system.
 */
@Injectable({ providedIn: 'root' })
export class Look {
  private readonly document = inject(DOCUMENT);
  private readonly designs = inject(DesignStore);
  private readonly isSystemDark = signal(false);
  // in a preview: the system's look that the page which frames it wants to see, for a shop that follows its visitor's
  private readonly shownSystem = signal<'light' | 'dark' | null>(null);
  private brand: Brand | null = null;
  private colors: BrandColors | null = null;

  /** The look that the shop keeps to, or `auto` where it follows its visitor's system. */
  readonly mode = computed(() => {
    const own = this.designs.design().choice('theme.mode') as LookMode;
    return own === 'auto' ? (this.shownSystem() ?? own) : own;
  });

  /** Whether the page shows dark now. */
  readonly isDark = computed(() => this.mode() === 'dark' || (this.mode() === 'auto' && this.isSystemDark()));

  constructor() {
    const query = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
    this.isSystemDark.set(query?.matches ?? false);
    query?.addEventListener('change', (event) => {
      this.isSystemDark.set(event.matches);
      this.applyMark();
    });
  }

  /** Puts the design on the page: before the first page is drawn, and again when a preview shows another design. */
  applyDesign(): void {
    const root = this.document.documentElement;
    const design = this.designs.design();
    const attributes = design.attributes();
    for (const name of design.attributeNames()) {
      const value = attributes[name];
      if (value === undefined) root.removeAttribute(name);
      else root.setAttribute(name, value);
    }
    // a preview's own look of the system stands where the design names none
    const mode = this.mode();
    if (mode !== 'auto') root.setAttribute('data-mode', mode);
    this.applyColors();
  }

  /** In a preview: shows a shop that follows its visitor's system as a light or a dark system has it; null for the browser's own. */
  showSystem(look: 'light' | 'dark' | null): void {
    this.shownSystem.set(look);
    this.applyDesign();
  }

  /** Gives the page the shop's brand: its colour through the whole look, and its mark on the browser's tab. */
  applyBrand(brand: Brand): void {
    this.brand = brand;
    this.applyColors();
  }

  // the brand's readable colours depend on the design's surfaces, and the design's accent on both, so every way leads here
  private applyColors(): void {
    this.colors = applyBrandColors(this.document, this.brand?.color);
    applyAccentColors(this.document, this.designs.design().color('theme.accent'), this.colors.surfaces);
    applyBarColors(this.document, this.colors.surfaces, this.mode());
    this.applyMark();
  }

  // A shop that is not known yet has no mark: the page's own empty one stands. The tab's mark goes by the system, as the
  // browser's tab strip does, whatever look the page keeps to.
  private applyMark(): void {
    if (this.brand && this.colors) applyBrandMark(this.document, this.brand, this.colors.palette, this.isSystemDark());
  }
}
