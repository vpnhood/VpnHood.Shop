/** A language the shop speaks. Its words are `src/dictionary/<code>.json`. */
export interface Language {
  readonly code: string;
  /** The language's name in its own script, as the menu shows it. */
  readonly name: string;
  /** The locale for the browser's own formats: prices, dates, numbers. */
  readonly intl: string;
  readonly rtl: boolean;
}

export const LANGUAGES: readonly Language[] = [
  { code: 'en', name: 'English', intl: 'en', rtl: false },
  { code: 'ar', name: 'العربية', intl: 'ar', rtl: true },
  { code: 'de', name: 'Deutsch', intl: 'de', rtl: false },
  { code: 'es', name: 'Español', intl: 'es', rtl: false },
  { code: 'fa', name: 'فارسی', intl: 'fa', rtl: true },
  { code: 'fr', name: 'Français', intl: 'fr', rtl: false },
  { code: 'hi', name: 'हिन्दी', intl: 'hi', rtl: false },
  { code: 'it', name: 'Italiano', intl: 'it', rtl: false },
  { code: 'pt', name: 'Português', intl: 'pt-PT', rtl: false },
  { code: 'pt-BR', name: 'Português (Brasil)', intl: 'pt-BR', rtl: false },
  { code: 'ru', name: 'Русский', intl: 'ru', rtl: false },
  { code: 'tr', name: 'Türkçe', intl: 'tr', rtl: false },
  { code: 'zh', name: '中文', intl: 'zh-Hans', rtl: false },
];

export const ENGLISH = LANGUAGES[0] as Language;

/**
 * The shop's language for a language tag, as a browser or the customer's saved choice gives one: "pt-BR" is Brazil's
 * Portuguese; any other region falls to its language ("pt-PT" to Portuguese, "fa-IR" to Persian, "zh-TW" to Chinese).
 * Null for a tag that the shop has no language for.
 */
export function findLanguage(candidate: string | null | undefined): Language | null {
  const tag = candidate?.trim().replace('_', '-').toLowerCase();
  if (!tag) return null;
  const exact = LANGUAGES.find((language) => language.code.toLowerCase() === tag);
  return exact ?? LANGUAGES.find((language) => language.code === tag.split('-')[0]) ?? null;
}

/** The first of the candidates the shop has a language for, else English. */
export function pickLanguage(candidates: readonly (string | null | undefined)[]): Language {
  for (const candidate of candidates) {
    const found = findLanguage(candidate);
    if (found) return found;
  }
  return ENGLISH;
}

/**
 * A text of the API in the page's language: its translation for the language, then for the language without its
 * region ("pt" for "pt-BR"), then the text itself.
 */
export function localized(text: string, translations: Readonly<Record<string, string>> | null | undefined, language: string): string;
export function localized(
  text: string | null,
  translations: Readonly<Record<string, string>> | null | undefined,
  language: string,
): string | null;
export function localized(
  text: string | null,
  translations: Readonly<Record<string, string>> | null | undefined,
  language: string,
): string | null {
  if (!translations) return text;
  const wanted = [language.toLowerCase(), language.toLowerCase().split('-')[0]];
  for (const code of wanted) {
    const found = Object.entries(translations).find(([key, value]) => key.toLowerCase() === code && value.trim() !== '');
    if (found) return found[1];
  }
  return text;
}
