import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { DEFAULT_DESIGN, Design, readDesign, readRootDesign } from './design';

/** The shop's design as its file held it, read before the app starts. */
export const SHOP_DESIGN = new InjectionToken<Design>('shop.design', { factory: () => DEFAULT_DESIGN });

const DESIGN_FILE = 'shop.design.json';

/** The design that a served page carries in itself, as data: `<script type="application/json" id="shop-design">`. */
const DESIGN_BLOCK = 'shop-design';

/** A design that has not come by then is given up: the shop shows in its own look rather than keep a buyer waiting. */
const LOAD_TIMEOUT_MS = 3000;

/**
 * Reads the shop's design: from the page itself where whoever served it wrote it in, so a page and its design are never
 * two publications; else from the file beside the page. A shop without one shows in the default look, and one whose
 * design can't be read in the look that its page came with: a design never stands between a customer and a purchase.
 */
export async function loadShopDesign(): Promise<Design> {
  try {
    const carried = document.getElementById(DESIGN_BLOCK)?.textContent;
    if (carried) return readDesign(JSON.parse(carried));

    const response = await fetch(new URL(DESIGN_FILE, document.baseURI), { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    if (!response.ok) return readRootDesign(document.documentElement);
    return readDesign(await response.json());
  } catch (error) {
    // for whoever hosts the shop: the visitor sees the look that the page came with, which is the default one of a plain page
    console.warn("The shop shows in the page's own look: its design could not be read.", error);
    return readRootDesign(document.documentElement);
  }
}

/** The design the pages show in: the shop's own, or the one a preview shows while it is being made. */
@Injectable({ providedIn: 'root' })
export class DesignStore {
  private readonly shown = signal(inject(SHOP_DESIGN));

  readonly design = this.shown.asReadonly();

  show(design: Design): void {
    this.shown.set(design);
  }
}
