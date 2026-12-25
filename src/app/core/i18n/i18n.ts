import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import english from '../../../dictionary/en.json';
import { THEME_TEXTS } from '../../../theme/texts';
import { Translations } from '../api/models';
import { formatDate, formatDateTime, formatFileSize, formatMoney, formatMonths, formatNumber, formatPercent } from '../format/format';
import { DesignStore } from '../design/design-store';
import { readStored, store } from '../util/storage';
import { ENGLISH, Language, findLanguage, localized, pickLanguage } from './languages';

/** A key of the dictionary: a text the page can show. */
export type WordKey = keyof typeof english;
export type Words = Readonly<Record<string, string>>;
export type WordParams = Readonly<Record<string, string | number>>;

/** A text in two pieces, around one of its values. */
export interface WordsAround {
  readonly before: string;
  readonly after: string;
}

const ENGLISH_WORDS: Words = english;

/** The customer's own choice from the language menu, kept for their next visit. */
const STORAGE_KEY = 'shop.language';

/** A dictionary that has not come by then is given up: the page shows in English instead of waiting on. */
const LOAD_TIMEOUT_MS = 8000;

// Unicode's isolates: what stands between one and its end keeps a direction of its own in any text around it.
// LRI reads left to right; FSI reads as its own first letter says.
const LRI = String.fromCharCode(0x2066);
const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);

/**
 * The page's language: its words, its direction, and the browser's formats (prices, dates, numbers) in it.
 * Every text a customer reads comes from here, as `{{ 'key' | t }}` in a template or `i18n.t('key')` in code.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  private readonly designs = inject(DesignStore);
  private readonly words = signal<Words>({});
  private requests = 0;

  readonly language = signal<Language>(ENGLISH);
  /** The locale of the browser's own formats. */
  readonly locale = computed(() => this.language().intl);

  /**
   * The language the page starts in: the customer's own choice, else the browser's languages, else English. A shop whose
   * design names its first language speaks that one to every visitor whose own first language it does not speak: a
   * browser lists English after nearly every language, whoever reads it or not, so the list's later ones are no word of
   * the visitor's then.
   */
  start(): Promise<void> {
    const own = readStored('local', STORAGE_KEY);
    const browsers = navigator.languages ?? [navigator.language];
    const first = findLanguage(this.designs.design().choice('languages.first'));
    const language = first ? (findLanguage(own) ?? findLanguage(browsers[0]) ?? first) : pickLanguage([own, ...browsers]);
    return this.use(language.code);
  }

  /** Shows the page in a language; `remember` keeps it as the customer's choice for their next visit. */
  async use(code: string, remember = false): Promise<void> {
    // the last choice wins: a language whose words arrive after a later choice's is dropped
    const request = ++this.requests;
    const wanted = pickLanguage([code]);
    const words = await this.load(wanted);
    if (request !== this.requests) return;

    // without its words (the network), English is better than a page turned round with nothing translated
    const language = words ? wanted : ENGLISH;
    this.words.set(words ?? {});
    this.language.set(language);
    this.document.documentElement.lang = language.code;
    this.document.documentElement.dir = language.rtl ? 'rtl' : 'ltr';
    // the choice itself is kept, also when its words did not arrive this time
    if (remember) store('local', STORAGE_KEY, wanted.code);
  }

  /**
   * A text in the page's language; `{name}` takes `params.name`. The shop's own words (src/theme/texts.ts) come first,
   * and English fills what the language lacks.
   */
  t(key: WordKey, params?: WordParams): string {
    const { text, own } = this.find(key);
    const filled = params ? text.replace(/\{(\w+)\}/g, (field, name: string) => (name in params ? String(params[name]) : field)) : text;
    // English in a right-to-left page stays one left-to-right piece: its full stop would else stand at the wrong end
    return own ? filled : this.ltr(filled);
  }

  /**
   * A text in two pieces, around its value `{field}`: for a page that sets that value apart, larger than the words
   * beside it. The text stays one sentence, and each language keeps its own order of the two. The page shows the three
   * in an element that takes its direction from them (`bdi`), so English in a right-to-left page reads as English.
   */
  around(key: WordKey, field: string): WordsAround {
    const { text } = this.find(key);
    const place = text.indexOf(`{${field}}`);
    return place < 0 ? { before: text, after: '' } : { before: text.slice(0, place), after: text.slice(place + field.length + 2) };
  }

  /** A text as it is written, before its values; `own` says whether the page's language has it. */
  private find(key: WordKey): { readonly text: string; readonly own: boolean } {
    const own = THEME_TEXTS[this.language().code]?.[key] ?? this.words()[key];
    return { text: own ?? THEME_TEXTS[ENGLISH.code]?.[key] ?? ENGLISH_WORDS[key] ?? key, own: own !== undefined };
  }

  /**
   * A text of the API (a product's name, a promotion's words) in the page's language, where it has a translation.
   * In a right-to-left page it keeps the direction of its own letters: a shop may have translated some texts only.
   */
  pick(text: string, translations: Translations | null | undefined): string {
    const picked = localized(text, translations, this.language().code);
    return this.language().rtl ? `${FSI}${picked}${PDI}` : picked;
  }

  /** A price with its currency. One left-to-right piece, also in a right-to-left sentence. */
  money(amount: number, currency: string): string {
    return this.ltr(formatMoney(amount, currency, this.locale()));
  }

  /** A term's length: "1 month", "12 months". */
  months(count: number): string {
    return formatMonths(count, this.locale());
  }

  date(time: string, style: 'long' | 'medium' = 'long'): string {
    return formatDate(time, this.locale(), style);
  }

  /** A day and its time. */
  dateTime(time: string): string {
    return formatDateTime(time, this.locale());
  }

  /** A whole number in the language's own digits. */
  number(value: number): string {
    return formatNumber(value, this.locale());
  }

  /** A whole number of per cent, such as "44%". */
  percent(value: number): string {
    return this.ltr(formatPercent(value, this.locale()));
  }

  /** A file's size, such as "146 MB". */
  fileSize(bytes: number): string {
    return this.ltr(formatFileSize(bytes, this.locale()));
  }

  /** A wait in seconds, such as "2 seconds". */
  seconds(count: number): string {
    return new Intl.NumberFormat(this.locale(), { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(count);
  }

  /**
   * A text that reads left to right (a price, a code, an id) as one piece, where the page reads right to left:
   * without it, the parts of "$4.00" change places inside a Persian sentence.
   */
  ltr(text: string): string {
    return this.language().rtl ? `${LRI}${text}${PDI}` : text;
  }

  /** A language's words; an empty set for English, which is in the page; null when they did not arrive. */
  private async load(language: Language): Promise<Words | null> {
    if (language.code === ENGLISH.code) return {};
    try {
      const response = await fetch(new URL(`dictionary/${language.code}.json`, this.document.baseURI), {
        signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const file: unknown = await response.json();
      if (typeof file !== 'object' || file === null) return null;
      return Object.fromEntries(Object.entries(file).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    } catch {
      return null;
    }
  }
}
