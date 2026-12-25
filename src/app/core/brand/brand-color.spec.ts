import { parseCssColor } from './brand';
import {
  ACCENT_PROPERTIES,
  DEFAULT_BRAND,
  Rgb,
  accentProperties,
  brandPalette,
  brandProperties,
  contrast,
  defaultSurfaces,
  parseHexColor,
} from './brand-color';

const rgb = (hex: string): Rgb => parseHexColor(hex) as Rgb;

describe('parseHexColor', () => {
  it('reads a hex colour, long or short', () => {
    expect(parseHexColor('#594ae2')).toEqual([89, 74, 226]);
    expect(parseHexColor(' #FFF ')).toEqual([255, 255, 255]);
  });

  it('takes anything else as no colour', () => {
    for (const value of [null, undefined, '', 'red', '#12345', 'rgb(1, 2, 3)', 'url(x)']) expect(parseHexColor(value)).toBeNull();
  });
});

describe('brandPalette', () => {
  // dark, mid and pale colours, and the two ends
  const colours = ['#594ae2', '#3b5bdb', '#0a2540', '#e03131', '#2f9e44', '#ff6b00', '#ffd43b', '#fff0f6', '#000000', '#ffffff', '#777777'];

  it('keeps what is written on the main button readable, whatever the colour', () => {
    for (const colour of colours) {
      const palette = brandPalette(rgb(colour));
      for (const look of [palette.light, palette.dark]) {
        expect(contrast(rgb(look.onFill), rgb(look.fill)), `${colour}: ${look.onFill} on ${look.fill}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the brand readable as text on every surface of both looks', () => {
    for (const colour of colours) {
      const brand = rgb(colour);
      const palette = brandPalette(brand);
      const surfaces = defaultSurfaces(brand);
      for (const background of Object.values(surfaces.light)) {
        expect(contrast(rgb(palette.light.ink), background), `${colour}: light ink`).toBeGreaterThanOrEqual(4.5);
      }
      for (const background of Object.values(surfaces.dark)) {
        expect(contrast(rgb(palette.dark.ink), background), `${colour}: dark ink`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("leaves a colour as it is where it already reads: the shop's own colour is what shows", () => {
    const palette = brandPalette(rgb('#594ae2'));
    expect(palette.brand).toBe('#594ae2');
    expect(palette.light).toEqual({ fill: '#594ae2', onFill: '#ffffff', ink: '#594ae2' });
    expect(palette.dark.fill).toBe('#594ae2');
    expect(palette.dark.onFill).toBe('#ffffff');
  });

  it('writes in black on a pale colour', () => {
    expect(brandPalette(rgb('#ffd43b')).light).toMatchObject({ fill: '#ffd43b', onFill: '#000000' });
  });

  it('gives a colour that would vanish into the page a form that shows', () => {
    // nearly black on the dark look, white on the light one
    expect(brandPalette(rgb('#0a2540')).dark.fill).not.toBe('#0a2540');
    expect(brandPalette(rgb('#ffffff')).light.fill).not.toBe('#ffffff');
  });

  it('is written as the custom properties the theme reads', () => {
    expect(brandProperties(brandPalette(rgb(DEFAULT_BRAND)))).toEqual({
      '--shop-brand': '#3b5bdb',
      '--shop-fill-light': '#3b5bdb',
      '--shop-on-fill-light': '#ffffff',
      '--shop-ink-light': '#3b5bdb',
      '--shop-fill-dark': '#3b5bdb',
      '--shop-on-fill-dark': '#ffffff',
      '--shop-ink-dark': '#7a8fe7',
    });
  });
});

describe('parseCssColor', () => {
  it('reads a colour as a browser writes a computed one', () => {
    expect(parseCssColor('rgb(246, 247, 249)')).toEqual([246, 247, 249]);
    expect(parseCssColor('rgba(10, 20, 30, 1)')).toEqual([10, 20, 30]);
    expect(parseCssColor('color(srgb 1 0.5 0)')).toEqual([255, 127.5, 0]);
  });

  it('has no colour for one it can see through, or does not know', () => {
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseCssColor('color(srgb 1 0.5 0 / 0.4)')).toBeNull();
    expect(parseCssColor('oklab(0.5 0.1 0.1)')).toBeNull();
    expect(parseCssColor('')).toBeNull();
  });
});

describe('accentProperties', () => {
  // dark, mid and pale colours, and the two ends, on the surfaces of a shop whose own colour is another one
  const colours = ['#e8590c', '#2f9e44', '#0a2540', '#ffd43b', '#fff0f6', '#000000', '#ffffff', '#777777'];
  const surfaces = defaultSurfaces(rgb('#594ae2'));

  it('names every property of the accent, and no other', () => {
    expect(Object.keys(accentProperties(rgb('#e8590c'), surfaces)).sort()).toEqual([...ACCENT_PROPERTIES].sort());
  });

  it('keeps the accent readable in each look: its words on its fill, and itself as text on the surfaces and on its own tint', () => {
    for (const colour of colours) {
      const shown = accentProperties(rgb(colour), surfaces);
      for (const [name, own] of Object.entries(surfaces)) {
        const part = (which: string): Rgb => rgb(shown[`--shop-accent-${which}-${name}`] ?? '');
        expect(contrast(part('on-fill'), part('fill')), `${colour}, ${name}: the words on the fill`).toBeGreaterThanOrEqual(4.5);
        for (const background of [own.page, own.surface, part('soft')]) {
          expect(contrast(part('ink'), background), `${colour}, ${name}: the text`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("tints the look's own surface with the accent, a little in the light and more in the dark", () => {
    const shown = accentProperties(rgb('#e8590c'), surfaces);
    expect(shown['--shop-accent-soft-light']).toBe('#fcebe2');
    expect(contrast(rgb(shown['--shop-accent-soft-dark'] ?? ''), surfaces.dark.surface)).toBeGreaterThan(1.2);
  });
});
