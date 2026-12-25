/**
 * The shop's colour, and the few forms of it that can't be left to CSS: what is written on it and in it must stay
 * readable (4.5:1) whatever colour a shop picks. Every other shade is derived in `src/theme/tokens.css` by `color-mix`.
 */
export interface BrandPalette {
  /** The shop's colour as given. */
  readonly brand: string;
  readonly light: BrandLook;
  readonly dark: BrandLook;
}

/** The brand in one look, light or dark. */
export interface BrandLook {
  /** What fills the main button: the brand, unless it would vanish into the surface behind it. */
  readonly fill: string;
  /** Text on the fill: white or black. */
  readonly onFill: string;
  /** The brand as text and icons on the look's surfaces. */
  readonly ink: string;
}

export type Rgb = readonly [number, number, number];

/** The backgrounds of one look that the brand's text and buttons sit on. */
export interface Surfaces {
  readonly page: Rgb;
  readonly surface: Rgb;
  /** The brand's own tint: a promotion's label, the featured plan. */
  readonly soft: Rgb;
}

/** The theme's own brand colour (--shop-brand in src/theme/tokens.css), for where the page can't read it there. */
export const DEFAULT_BRAND = '#3b5bdb';

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

const READABLE = 4.5;
// Under these a filled button is hard to tell from the surface behind it. A pale colour still shows on white by its
// hue; a dark one on a dark page does not, so the dark look asks for more.
const LIGHT_FILL_VISIBLE = 1.1;
const DARK_FILL_VISIBLE = 1.5;

export function parseHexColor(color: string | null | undefined): Rgb | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color?.trim() ?? '');
  if (!match?.[1]) return null;
  const hex = match[1].length === 3 ? [...match[1]].map((c) => c + c).join('') : match[1];
  return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
}

export function toHex(color: Rgb): string {
  return `#${color.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** `amount` of `b` in `a`, as CSS's `color-mix(in srgb, ...)` does it. */
export function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [a[0] + (b[0] - a[0]) * amount, a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of two colours as WCAG counts it: 1 (none) to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The colour moved towards `end` just far enough to read on every one of the backgrounds. */
function readableOn(color: Rgb, end: Rgb, backgrounds: readonly Rgb[]): Rgb {
  for (let step = 0; step <= 25; step++) {
    // rounded as it will be written, so the written colour is the one that was measured
    const written = parseHexColor(toHex(mix(color, end, step / 25))) ?? end;
    if (backgrounds.every((background) => contrast(written, background) >= READABLE)) return written;
  }
  return end;
}

function look(brand: Rgb, end: Rgb, surfaces: Surfaces, visible: number): BrandLook {
  const ink = readableOn(brand, end, [surfaces.page, surfaces.surface, surfaces.soft]);
  const fill = contrast(brand, surfaces.surface) >= visible ? brand : ink;
  return {
    fill: toHex(fill),
    // white reads on every colour that black does not: the two meet at about 4.6:1
    onFill: contrast(fill, WHITE) >= READABLE ? '#ffffff' : '#000000',
    ink: toHex(ink),
  };
}

/**
 * The surfaces as `src/theme/tokens.css` mixes them when nothing was changed there. The page measures its real ones
 * (brand.ts); these stand in where it can't.
 */
export function defaultSurfaces(brand: Rgb): { readonly light: Surfaces; readonly dark: Surfaces } {
  const darkSurface = mix([23, 26, 32], brand, 0.06);
  return {
    light: { page: mix([246, 247, 249], brand, 0.04), surface: WHITE, soft: mix(WHITE, brand, 0.12) },
    dark: { page: mix([13, 15, 19], brand, 0.05), surface: darkSurface, soft: mix(darkSurface, brand, 0.22) },
  };
}

/** The brand's forms for both looks, readable on the given surfaces. */
export function brandPalette(brand: Rgb, surfaces = defaultSurfaces(brand)): BrandPalette {
  return {
    brand: toHex(brand),
    light: look(brand, BLACK, surfaces.light, LIGHT_FILL_VISIBLE),
    dark: look(brand, WHITE, surfaces.dark, DARK_FILL_VISIBLE),
  };
}

// how much of an accent is in its own tint, on a look's surface: as the brand's tint is mixed in tokens.css
const LIGHT_TINT = 0.12;
const DARK_TINT = 0.22;

/**
 * A second colour, which a shop's design may name for the featured plan and an offer's label: as the custom properties
 * that `src/theme/tokens.css` reads for them. Each look has the colour as a fill with white or black words, as text
 * that reads on the look's surfaces and on its own tint, and that tint.
 */
export function accentProperties(
  accent: Rgb,
  surfaces: { readonly light: Surfaces; readonly dark: Surfaces },
): Readonly<Record<string, string>> {
  const properties: Record<string, string> = {};
  for (const [name, own, end, tint, visible] of [
    ['light', surfaces.light, BLACK, LIGHT_TINT, LIGHT_FILL_VISIBLE],
    ['dark', surfaces.dark, WHITE, DARK_TINT, DARK_FILL_VISIBLE],
  ] as const) {
    // rounded as it will be written, so the written tint is the one that the text was measured on
    const soft = parseHexColor(toHex(mix(own.surface, accent, tint))) ?? own.soft;
    const shown = look(accent, end, { ...own, soft }, visible);
    properties[`--shop-accent-fill-${name}`] = shown.fill;
    properties[`--shop-accent-on-fill-${name}`] = shown.onFill;
    properties[`--shop-accent-ink-${name}`] = shown.ink;
    properties[`--shop-accent-soft-${name}`] = toHex(soft);
  }
  return properties;
}

/** The names of those properties: what is taken off the page again for a design without an accent. */
export const ACCENT_PROPERTIES = ['light', 'dark'].flatMap((name) =>
  ['fill', 'on-fill', 'ink', 'soft'].map((part) => `--shop-accent-${part}-${name}`),
);

/** The palette as the custom properties `src/theme/tokens.css` reads. */
export function brandProperties(palette: BrandPalette): Readonly<Record<string, string>> {
  return {
    '--shop-brand': palette.brand,
    '--shop-fill-light': palette.light.fill,
    '--shop-on-fill-light': palette.light.onFill,
    '--shop-ink-light': palette.light.ink,
    '--shop-fill-dark': palette.dark.fill,
    '--shop-on-fill-dark': palette.dark.onFill,
    '--shop-ink-dark': palette.dark.ink,
  };
}
