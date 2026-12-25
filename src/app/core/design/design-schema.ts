import schema from '../../../design/schema.json';

/**
 * What a shop's design can choose: `src/design/schema.json`, which the build also hands out as `design/schema.json`.
 * A tool that edits designs makes its form from that file, and its labels from `design/labels/<language>.json`.
 *
 * A setting's id, a choice's options and what each means are kept for good: a design that was written once is read by
 * every later build. Something that works another way gets an id of its own.
 */
export type SettingKind = 'choice' | 'toggle' | 'color' | 'text' | 'url';

export interface SettingSchema {
  readonly id: string;
  readonly kind: SettingKind;
  /** A choice's and a toggle's value where a design names none. The other kinds have none: no colour, no words, no address. */
  readonly default?: string | boolean;
  /** A choice's values. */
  readonly options?: readonly string[];
  /** The attribute of the page's root that carries a choice, for the styles to read. */
  readonly attribute?: string;
  /**
   * The choice whose value, `light` or `dark`, is the colour scheme that a page tells the browser before its styles have
   * come (the `color-scheme` tag of `index.html`). Whoever writes a design into a page writes that too: a shop that is
   * always dark never starts with a white page on a light device.
   */
  readonly scheme?: boolean;
  /** How long a text may be, in characters. */
  readonly max?: number;
  /** The sites an address may lead to, each with the names under it. */
  readonly hosts?: readonly string[];
}

export interface GroupSchema {
  readonly id: string;
  /** The page that shows what the group changes: `plans`, `checkout`, `order`, `download`. */
  readonly page: string;
  readonly settings: readonly SettingSchema[];
}

export interface DesignSchema {
  /** The format of a design's file that this list is for. */
  readonly format: number;
  /** The languages that the shop speaks: a seller's own text can be written in each. */
  readonly languages: readonly string[];
  readonly groups: readonly GroupSchema[];
}

export const DESIGN_SCHEMA = schema as DesignSchema;
