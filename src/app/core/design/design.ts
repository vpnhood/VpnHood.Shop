import { LANGUAGES, localized } from '../i18n/languages';
import { DESIGN_SCHEMA, DesignSchema, SettingSchema } from './design-schema';

/** A text of the seller's own: their words, and the same in other languages. */
export interface DesignText {
  readonly text: string;
  readonly translations: Readonly<Record<string, string>>;
}

type SettingValue = string | boolean | DesignText | null;

/** How long a text may be where its setting names no length. */
const TEXT_MAX = 200;

/**
 * A shop's design as the pages read it: every setting that this build knows, each with the design's value or its
 * default. Asking for a setting that the build doesn't have, or by another kind than its own, is a fault of the page
 * and fails at once.
 */
export class Design {
  constructor(
    private readonly settings: ReadonlyMap<string, SettingSchema>,
    private readonly values: ReadonlyMap<string, SettingValue>,
  ) {}

  /** One of a choice's options. */
  choice(id: string): string {
    return this.value(id, 'choice') as string;
  }

  toggle(id: string): boolean {
    return this.value(id, 'toggle') as boolean;
  }

  /** A colour as `#rrggbb`; null where the design names none. */
  color(id: string): string | null {
    return this.value(id, 'color') as string | null;
  }

  /** An https address; null where the design names none. */
  url(id: string): string | null {
    return this.value(id, 'url') as string | null;
  }

  /** The seller's own words in a language; null where the design has none, and the page's own words stand. */
  text(id: string, language: string): string | null {
    const value = this.value(id, 'text') as DesignText | null;
    return value ? localized(value.text, value.translations, language) : null;
  }

  /**
   * The choices that the styles read, as attributes of the page's root. One at its default has none: the styles' own
   * look is the default's.
   */
  attributes(): Readonly<Record<string, string>> {
    const attributes: Record<string, string> = {};
    for (const setting of this.settings.values()) {
      const value = this.values.get(setting.id);
      if (setting.attribute && typeof value === 'string' && value !== setting.default) attributes[setting.attribute] = value;
    }
    return attributes;
  }

  /** Every attribute a design may put on the page's root. */
  attributeNames(): readonly string[] {
    return [...this.settings.values()].flatMap((setting) => (setting.attribute ? [setting.attribute] : []));
  }

  private value(id: string, kind: SettingSchema['kind']): SettingValue {
    const setting = this.settings.get(id);
    if (setting?.kind !== kind) throw new Error(`The design has no ${kind} "${id}".`);
    return this.values.get(id) ?? null;
  }
}

/**
 * Reads a design as its file holds it, as a stranger's: a value that is not what its kind allows is passed over, and
 * the setting has its default. So has a setting that the file doesn't name. An id that this build doesn't know is
 * passed over too, so a design that a later build's options went into is read by an earlier build.
 */
export function readDesign(file: unknown, schema: DesignSchema = DESIGN_SCHEMA): Design {
  const given = isRecord(file) && isRecord(file['settings']) ? file['settings'] : {};
  const settings = new Map<string, SettingSchema>();
  const values = new Map<string, SettingValue>();
  for (const setting of schema.groups.flatMap((group) => group.settings)) {
    settings.set(setting.id, setting);
    values.set(setting.id, readValue(setting, given[setting.id]));
  }
  return new Design(settings, values);
}

/** The design of a shop that has none: every setting at its default. */
export const DEFAULT_DESIGN = readDesign(null);

/**
 * The design that a page's root says of itself: the choices that whoever served the page wrote on it as attributes.
 * It stands in for a design that could not be read, so a shop keeps the look that its first frame had.
 */
export function readRootDesign(root: Element, schema: DesignSchema = DESIGN_SCHEMA): Design {
  const settings: Record<string, string> = {};
  for (const setting of schema.groups.flatMap((group) => group.settings)) {
    const value = setting.attribute ? root.getAttribute(setting.attribute) : null;
    if (value !== null) settings[setting.id] = value;
  }
  return readDesign({ settings }, schema);
}

function readValue(setting: SettingSchema, value: unknown): SettingValue {
  switch (setting.kind) {
    case 'choice':
      return typeof value === 'string' && setting.options?.includes(value) ? value : (setting.default ?? null);
    case 'toggle':
      return typeof value === 'boolean' ? value : setting.default === true;
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
    case 'url':
      return readUrl(value, setting.hosts);
    case 'text':
      return readText(value, setting.max ?? TEXT_MAX);
  }
}

/** An https address with no name or password in it, at one of the sites it may lead to where the setting names them. */
function readUrl(value: unknown, hosts: readonly string[] | undefined): string | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') return null;
  // a setting that names no site allows every site: the same for a list that is empty, as the service reads it
  const isAllowed = !hosts?.length || hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  return isAllowed ? url.href : null;
}

function readText(value: unknown, max: number): DesignText | null {
  if (!isRecord(value)) return null;
  const text = cut(value['text'], max);
  if (text === null) return null;

  const translations: Record<string, string> = {};
  const given = isRecord(value['translations']) ? value['translations'] : {};
  for (const language of LANGUAGES) {
    const translated = cut(given[language.code], max);
    if (translated !== null) translations[language.code] = translated;
  }
  return { text, translations };
}

/**
 * A text as a page may show it: one line, without the characters that steer a line's direction or do nothing a reader
 * sees, without the space around it, and no longer than it may be, counted in whole characters. Null for none.
 */
function cut(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const plain = value.replace(/\s+/g, ' ').replace(HIDDEN, '');
  const text = [...plain.trim()].slice(0, max).join('').trim();
  return text === '' ? null : text;
}

/**
 * What a text of a stranger's may not carry: control characters, the marks and embeddings that turn a line's direction,
 * and the isolates. A page shows such a text in a `bdi`, which gives it the direction of its own letters.
 */
const HIDDEN = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
