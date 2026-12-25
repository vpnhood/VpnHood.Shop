import english from '../../../design/labels/en.json';
import { LANGUAGES } from '../i18n/languages';
import { DEFAULT_DESIGN, readDesign, readRootDesign } from './design';
import { DESIGN_SCHEMA, DesignSchema, SettingSchema } from './design-schema';

/** A list of every kind, apart from the build's own: the reader is tried on it, whatever the shop offers today. */
const SCHEMA: DesignSchema = {
  format: 1,
  languages: ['en', 'fa'],
  groups: [
    {
      id: 'theme',
      page: 'plans',
      settings: [
        { id: 'theme.preset', kind: 'choice', default: 'classic', options: ['classic', 'soft'], attribute: 'data-theme' },
        { id: 'theme.mode', kind: 'choice', default: 'auto', options: ['auto', 'light', 'dark'], attribute: 'data-mode' },
        { id: 'theme.accent', kind: 'color' },
      ],
    },
    {
      id: 'frame',
      page: 'plans',
      settings: [
        { id: 'header.name', kind: 'toggle', default: true },
        { id: 'header.quiet', kind: 'toggle' },
        { id: 'footer.note', kind: 'text', max: 20 },
        { id: 'footer.telegram', kind: 'url', hosts: ['t.me', 'telegram.me'] },
        { id: 'footer.site', kind: 'url' },
        { id: 'footer.anywhere', kind: 'url', hosts: [] },
      ],
    },
  ],
};

const read = (settings: unknown) => readDesign({ format: 1, settings }, SCHEMA);

describe('readDesign', () => {
  it('gives every setting its default where there is no design, or none that can be read', () => {
    for (const file of [null, undefined, 'text', 7, [], {}, { settings: null }, { settings: [] }, { settings: 'soft' }]) {
      const design = readDesign(file, SCHEMA);
      expect(design.choice('theme.preset')).toBe('classic');
      expect(design.choice('theme.mode')).toBe('auto');
      expect(design.color('theme.accent')).toBeNull();
      expect(design.toggle('header.name')).toBe(true);
      expect(design.toggle('header.quiet')).toBe(false);
      expect(design.text('footer.note', 'en')).toBeNull();
      expect(design.url('footer.telegram')).toBeNull();
      expect(design.attributes()).toEqual({});
    }
  });

  it('takes a choice that is one of its options, and no other', () => {
    expect(read({ 'theme.preset': 'soft' }).choice('theme.preset')).toBe('soft');
    for (const value of ['Soft', 'neon', '', 7, true, null, ['soft'], { value: 'soft' }]) {
      expect(read({ 'theme.preset': value }).choice('theme.preset')).toBe('classic');
    }
  });

  it('takes a toggle that is yes or no', () => {
    expect(read({ 'header.name': false }).toggle('header.name')).toBe(false);
    expect(read({ 'header.quiet': true }).toggle('header.quiet')).toBe(true);
    for (const value of ['false', 0, null, {}]) expect(read({ 'header.name': value }).toggle('header.name')).toBe(true);
  });

  it('takes a colour of six digits, in small letters', () => {
    expect(read({ 'theme.accent': '#E2A04A' }).color('theme.accent')).toBe('#e2a04a');
    for (const value of ['#fff', 'e2a04a', '#e2a04a80', 'red', 'rgb(1,2,3)', 'var(--x)', '#e2a04a;color:red', 7, null]) {
      expect(read({ 'theme.accent': value }).color('theme.accent')).toBeNull();
    }
  });

  it('takes an https address alone, with nobody named in it', () => {
    expect(read({ 'footer.site': 'https://example.com/about' }).url('footer.site')).toBe('https://example.com/about');
    for (const value of [
      'http://example.com',
      'javascript:alert(1)',
      'data:text/html,x',
      '//example.com',
      '/about',
      'example.com',
      'https://user:secret@example.com',
      'https://user@example.com',
      7,
      null,
    ]) {
      expect(read({ 'footer.site': value }).url('footer.site')).toBeNull();
    }
  });

  it('takes an address at any site where its setting names none, also by an empty list, as the service reads one', () => {
    expect(read({ 'footer.anywhere': 'https://example.org/x' }).url('footer.anywhere')).toBe('https://example.org/x');
    expect(read({ 'footer.anywhere': 'http://example.org/x' }).url('footer.anywhere')).toBeNull();
  });

  it('takes an address only at a site it may lead to, or under one', () => {
    expect(read({ 'footer.telegram': 'https://t.me/falconvpn' }).url('footer.telegram')).toBe('https://t.me/falconvpn');
    expect(read({ 'footer.telegram': 'https://www.telegram.me/falconvpn' }).url('footer.telegram')).toBe(
      'https://www.telegram.me/falconvpn',
    );
    for (const value of ['https://t.me.example.com/x', 'https://example.com/t.me', 'https://not-t.me/x', 'https://xt.me/x']) {
      expect(read({ 'footer.telegram': value }).url('footer.telegram')).toBeNull();
    }
  });

  it("shows a text in the page's language, then in its language without the region, then as it was written", () => {
    const design = read({ 'footer.note': { text: 'Stay private', translations: { fa: 'امن بمانید', pt: 'Fique seguro' } } });
    expect(design.text('footer.note', 'fa')).toBe('امن بمانید');
    expect(design.text('footer.note', 'pt-BR')).toBe('Fique seguro');
    expect(design.text('footer.note', 'de')).toBe('Stay private');
  });

  it('cuts a text at its length in whole characters, and drops what is empty or in no language of the shop', () => {
    const design = read({
      'footer.note': { text: `  ${'\u{1F985}'.repeat(30)}  `, translations: { fa: '   ', de: 7, xx: 'Unknown', FA: 'امن' } },
    });
    expect(design.text('footer.note', 'en')).toBe('\u{1F985}'.repeat(20));
    expect(design.text('footer.note', 'fa')).toBe('\u{1F985}'.repeat(20));
    expect(design.text('footer.note', 'xx')).toBe('\u{1F985}'.repeat(20));
  });

  it("drops what a reader can't see and what turns a line round, and makes one line of several", () => {
    const design = read({ 'footer.note': { text: 'Stay\u202e private\n\tnow\u2066\u200f\u0007', translations: {} } });
    expect(design.text('footer.note', 'en')).toBe('Stay private now');
  });

  it('has no text without the words themselves', () => {
    for (const value of ['Stay private', { translations: { fa: 'امن' } }, { text: '  ' }, { text: 7 }, ['Stay private'], null]) {
      expect(read({ 'footer.note': value }).text('footer.note', 'fa')).toBeNull();
    }
  });

  it("passes over what a later build's design holds: an id, an option, a format", () => {
    const design = readDesign({ format: 2, settings: { 'theme.preset': 'neon', 'theme.mode': 'dark', 'plans.columns': 3 } }, SCHEMA);
    expect(design.choice('theme.preset')).toBe('classic');
    expect(design.choice('theme.mode')).toBe('dark');
  });

  it("gives the styles the choices that differ from the default, as attributes of the page's root", () => {
    expect(read({ 'theme.preset': 'soft', 'theme.mode': 'auto' }).attributes()).toEqual({ 'data-theme': 'soft' });
    expect(read({ 'theme.mode': 'dark' }).attributes()).toEqual({ 'data-mode': 'dark' });
    expect(read({}).attributeNames()).toEqual(['data-theme', 'data-mode']);
  });

  it('fails for a setting that the build does not have, or of another kind', () => {
    const design = read({});
    expect(() => design.choice('theme.shape')).toThrow();
    expect(() => design.toggle('theme.preset')).toThrow();
    expect(() => design.text('theme.accent', 'en')).toThrow();
  });
});

describe('readRootDesign', () => {
  it("is what the page's root says of itself, where a served page came with its look and its design could not be read", () => {
    const root = document.createElement('html');
    root.setAttribute('data-theme', 'soft');
    root.setAttribute('data-mode', 'dark');
    const design = readRootDesign(root, SCHEMA);
    expect(design.choice('theme.preset')).toBe('soft');
    expect(design.choice('theme.mode')).toBe('dark');
    expect(design.attributes()).toEqual({ 'data-theme': 'soft', 'data-mode': 'dark' });
  });

  it('is the default look for a plain page, and for an attribute that says nothing the build knows', () => {
    const root = document.createElement('html');
    expect(readRootDesign(root, SCHEMA).attributes()).toEqual({});
    root.setAttribute('data-theme', 'neon');
    expect(readRootDesign(root, SCHEMA).choice('theme.preset')).toBe('classic');
  });
});

/**
 * What a release has offered. Designs that name these are kept by whoever hosts each shop, and nobody rewrites them: a
 * setting keeps its id, its kind, its default and its attribute, and an option stays. A release adds to this list, a
 * setting or an option, and takes nothing from it.
 */
const RELEASED: readonly SettingSchema[] = [
  { id: 'theme.preset', kind: 'choice', default: 'classic', options: ['classic', 'soft', 'sharp', 'paper'], attribute: 'data-theme' },
  { id: 'theme.mode', kind: 'choice', default: 'auto', options: ['auto', 'light', 'dark'], attribute: 'data-mode' },
  { id: 'theme.corners', kind: 'choice', default: 'auto', options: ['auto', 'square', 'rounded', 'round'], attribute: 'data-corners' },
  { id: 'theme.font', kind: 'choice', default: 'sans', options: ['sans', 'serif'], attribute: 'data-font' },
  { id: 'theme.accent', kind: 'color' },
  { id: 'header.name', kind: 'toggle', default: true },
  { id: 'header.layout', kind: 'choice', default: 'start', options: ['start', 'center'], attribute: 'data-header' },
  { id: 'plans.layout', kind: 'choice', default: 'cards', options: ['cards', 'rows', 'switch', 'auto'] },
  { id: 'plans.price', kind: 'choice', default: 'total', options: ['total', 'monthly'] },
  { id: 'plans.saving', kind: 'choice', default: 'none', options: ['none', 'percent'] },
  { id: 'plans.badge', kind: 'choice', default: 'best_value', options: ['best_value', 'recommended', 'none'] },
  {
    id: 'languages.first',
    kind: 'choice',
    default: 'auto',
    options: ['auto', 'en', 'ar', 'de', 'es', 'fa', 'fr', 'hi', 'it', 'pt', 'pt-BR', 'ru', 'tr', 'zh'],
  },
  { id: 'checkout.code_box', kind: 'choice', default: 'open', options: ['open', 'link'] },
];

describe("the build's own list of settings", () => {
  const settings = DESIGN_SCHEMA.groups.flatMap((group) => group.settings);
  const labels: Record<string, string> = english;

  it('keeps what a release has offered: each setting as it was, with every option it had', () => {
    expect(DESIGN_SCHEMA.format).toBe(1);
    for (const released of RELEASED) {
      const setting = settings.find((x) => x.id === released.id);
      expect(setting, released.id).toBeDefined();
      expect(setting?.kind, released.id).toBe(released.kind);
      expect(setting?.default, released.id).toBe(released.default);
      expect(setting?.attribute, released.id).toBe(released.attribute);
      for (const option of released.options ?? []) expect(setting?.options, `${released.id}: ${option}`).toContain(option);
    }
  });

  it('holds every setting and option of the build in that list, so that the next release keeps them too', () => {
    for (const setting of settings) {
      const released = RELEASED.find((x) => x.id === setting.id);
      expect(released, `"${setting.id}" is not in the list of what is released`).toBeDefined();
      expect(released?.options ?? [], setting.id).toEqual(setting.options ?? []);
    }
  });

  it('names each setting once, and each attribute once', () => {
    const ids = settings.map((setting) => setting.id);
    expect(new Set(ids).size).toBe(ids.length);
    const attributes = settings.flatMap((setting) => (setting.attribute ? [setting.attribute] : []));
    expect(new Set(attributes).size).toBe(attributes.length);
    expect(new Set(DESIGN_SCHEMA.groups.map((group) => group.id)).size).toBe(DESIGN_SCHEMA.groups.length);
  });

  it('gives each choice its options and a default among them', () => {
    for (const setting of settings.filter((x) => x.kind === 'choice')) {
      expect(setting.options?.length ?? 0, setting.id).toBeGreaterThan(1);
      expect(setting.options, setting.id).toContain(setting.default);
    }
  });

  it("writes an attribute that the styles can read: a choice's alone, as data-…, with plain words for values", () => {
    for (const setting of settings.filter((x) => x.attribute)) {
      expect(setting.kind, setting.id).toBe('choice');
      expect(setting.attribute, setting.id).toMatch(/^data-[a-z]+(-[a-z]+)*$/);
      for (const option of setting.options ?? []) expect(option, setting.id).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/);
    }
  });

  it('has an English label for every group, setting and option, and no label of something that is gone', () => {
    const wanted = [
      ...DESIGN_SCHEMA.groups.map((group) => `group.${group.id}`),
      ...settings.map((setting) => setting.id),
      ...settings.flatMap((setting) => (setting.options ?? []).map((option) => `${setting.id}.${option}`)),
    ];
    for (const key of wanted) expect(labels[key]?.trim() ?? '', key).not.toBe('');
    const known = new Set([...wanted, ...settings.map((setting) => `${setting.id}.help`)]);
    for (const key of Object.keys(labels)) expect(known.has(key), `"${key}" labels nothing`).toBe(true);
  });

  it('names the languages of the shop, and no other', () => {
    expect(DESIGN_SCHEMA.languages).toEqual(LANGUAGES.map((language) => language.code));
  });

  it("offers each of the shop's languages as its first one, beside the visitor's own way", () => {
    const first = settings.find((setting) => setting.id === 'languages.first');
    expect(first?.options).toEqual(['auto', ...LANGUAGES.map((language) => language.code)]);
    for (const language of LANGUAGES) expect(labels[`languages.first.${language.code}`]).toBe(language.name);
  });

  it('is at its defaults for a shop without a design', () => {
    expect(DEFAULT_DESIGN.attributes()).toEqual({});
  });
});
