import { Shop } from '../api/models';
import { safeUrl } from '../security/safe-url';
import {
  ACCENT_PROPERTIES,
  BrandPalette,
  DEFAULT_BRAND,
  Rgb,
  Surfaces,
  accentProperties,
  brandPalette,
  brandProperties,
  defaultSurfaces,
  parseHexColor,
  toHex,
} from './brand-color';

/** The brand's colours as the page has them: its readable forms, and the surfaces they were made to read on. */
export interface BrandColors {
  readonly palette: BrandPalette;
  readonly surfaces: { readonly light: Surfaces; readonly dark: Surfaces };
}

/** Which look the shop keeps to: the visitor's own, or one of the two for everybody. */
export type LookMode = 'auto' | 'light' | 'dark';

/**
 * Gives the page the brand's colour through the whole look. The surfaces are measured on the page as it is, so this
 * runs after the shop's design is on the page, and again when the design changes.
 */
export function applyBrandColors(document: Document, color: string | null | undefined): BrandColors {
  const root = document.documentElement;

  // The colour itself first: the surfaces measured next are mixed from it. A shop without one takes the theme's.
  const own = parseHexColor(color);
  if (own) root.style.setProperty('--shop-brand', toHex(own));
  else root.style.removeProperty('--shop-brand');
  const brand = own ?? measure(document, ['--shop-brand'])[0] ?? (parseHexColor(DEFAULT_BRAND) as Rgb);
  const surfaces = measureSurfaces(document, brand);
  const palette = brandPalette(brand, surfaces);
  for (const [name, value] of Object.entries(brandProperties(palette))) root.style.setProperty(name, value);
  return { palette, surfaces };
}

/**
 * Gives the featured plan and an offer's label a colour of their own, where the shop's design names one: made to read on
 * the surfaces that the brand's colours were measured on. Without one they keep the brand's, as the tokens have it.
 */
export function applyAccentColors(document: Document, color: string | null, surfaces: BrandColors['surfaces']): void {
  const root = document.documentElement;
  const accent = parseHexColor(color);
  for (const name of ACCENT_PROPERTIES) root.style.removeProperty(name);
  if (accent) for (const [name, value] of Object.entries(accentProperties(accent, surfaces))) root.style.setProperty(name, value);
}

/**
 * The browser's own bars take the page's colour: in both looks where the shop follows its visitor's system, and in the
 * one look that a shop keeps to.
 */
export function applyBarColors(document: Document, surfaces: BrandColors['surfaces'], mode: LookMode): void {
  setThemeColor(document, 'light', toHex((mode === 'dark' ? surfaces.dark : surfaces.light).page));
  setThemeColor(document, 'dark', toHex((mode === 'light' ? surfaces.light : surfaces.dark).page));
}

/**
 * Puts the brand's mark on the browser's tab and on a phone's home screen. `isDark` is the look of what stands around
 * the mark there: the browser's own tab strip, which follows the visitor's system.
 */
export function applyBrandMark(
  document: Document,
  shop: Pick<Shop, 'name' | 'iconUrl' | 'darkIconUrl'>,
  palette: BrandPalette,
  isDark: boolean,
): void {
  const icon = iconAddress(document, shop.iconUrl, true);
  const darkIcon = iconAddress(document, shop.darkIconUrl, true);
  const letter = letterIcon(initialOf(shop.name), palette.light.fill, palette.light.onFill);
  setLink(document, 'icon', (isDark ? darkIcon : null) ?? icon ?? letter);

  // for a phone's home screen, which asks for a large one
  const large = iconAddress(document, shop.iconUrl, false);
  if (large) setLink(document, 'apple-touch-icon', large);
}

/** Where the page gets an icon of the shop's: the whole one, or the small copy for a bar or a tab. Null for a shop without one. */
export function iconAddress(document: Document, address: string | null | undefined, isSmall: boolean): string | null {
  // a picture handed over as data, as a preview is given its shop's icon: no address to ask, and nothing a browser runs
  if (address && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(address)) return address;
  const safe = safeUrl(address, document.baseURI);
  if (safe === null || !isSmall) return safe;
  const small = new URL(safe);
  small.searchParams.set('size', '128');
  return small.href;
}

/** A person's initials: the first letters of their name's first two words, or of their email address. */
export function initialsOf(name: string): string {
  const own = name.includes('@') ? name.slice(0, name.indexOf('@')) : name;
  const words = own.split(/[\s._-]+/).filter((word) => word !== '');
  return words.slice(0, 2).map(initialOf).join('');
}

/** The first letter of a name, as a brand's mark: one whole character, also where it is an emoji or has accents. */
export function initialOf(name: string | null | undefined): string {
  const text = name?.trim() ?? '';
  if (!text) return '';
  const first = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter().segment(text)][0]?.segment : [...text][0];
  return (first ?? '').toLocaleUpperCase();
}

/**
 * The theme's surfaces as the browser mixes them for this brand, in both looks. Measured rather than known, so a
 * shop that changes its tokens keeps readable brand text without touching any code.
 */
function measureSurfaces(document: Document, brand: Rgb): { readonly light: Surfaces; readonly dark: Surfaces } {
  const fallback = defaultSurfaces(brand);
  const [lightPage, lightSurface, lightSoft, darkPage, darkSurface, darkSoft] = measure(document, [
    '--shop-page-light',
    '--shop-surface-light',
    '--shop-soft-light',
    '--shop-page-dark',
    '--shop-surface-dark',
    '--shop-soft-dark',
  ]);
  return {
    light: {
      page: lightPage ?? fallback.light.page,
      surface: lightSurface ?? fallback.light.surface,
      soft: lightSoft ?? fallback.light.soft,
    },
    dark: {
      page: darkPage ?? fallback.dark.page,
      surface: darkSurface ?? fallback.dark.surface,
      soft: darkSoft ?? fallback.dark.soft,
    },
  };
}

/** The colours of the theme's tokens as the browser works them out; null for one it has no plain colour for. */
function measure(document: Document, tokens: readonly string[]): (Rgb | null)[] {
  const view = document.defaultView;
  if (!view || !document.body) return tokens.map(() => null);

  const probe = document.createElement('span');
  probe.hidden = true;
  document.body.append(probe);
  try {
    return tokens.map((token) => {
      probe.style.backgroundColor = `var(${token})`;
      return parseCssColor(view.getComputedStyle(probe).backgroundColor);
    });
  } finally {
    probe.remove();
  }
}

/** A colour as a browser writes a computed one: `rgb(1, 2, 3)` or `color(srgb 0.1 0.2 0.3)`. Null for one it can't see through. */
export function parseCssColor(text: string): Rgb | null {
  const numbers = (text.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? []).map(Number);
  const [r, g, b, alpha] = numbers;
  if (r === undefined || g === undefined || b === undefined || (alpha !== undefined && alpha < 1)) return null;
  if (/^rgba?\(/.test(text)) return [r, g, b];
  if (/^color\(srgb /.test(text)) return [r * 255, g * 255, b * 255];
  return null;
}

function setThemeColor(document: Document, look: 'light' | 'dark', color: string): void {
  const media = `(prefers-color-scheme: ${look})`;
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[name="theme-color"][media="${media}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.media = media;
    document.head.append(meta);
  }
  meta.content = color;
}

function setLink(document: Document, rel: 'icon' | 'apple-touch-icon', address: string): void {
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement('link');
    link.rel = rel;
    document.head.append(link);
  }
  link.href = address;
}

/** The mark of a shop without an icon, for the browser's tab: its first letter on its colour. */
function letterIcon(letter: string, fill: string, onFill: string): string {
  const escaped = letter.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${fill}"/>` +
    `<text x="32" y="33" font-family="system-ui,sans-serif" font-size="36" font-weight="700" text-anchor="middle" ` +
    `dominant-baseline="central" fill="${onFill}">${escaped}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
