/**
 * Your shop's own words. A text here is shown instead of the dictionary's (`src/dictionary/<language>.json`), so the
 * dictionary files stay as they came and take updates without conflicts.
 *
 * By language, then by the dictionary's key:
 *
 *   en: { 'steps.install': 'Get the Falcon app from your app store.' },
 *   de: { 'steps.install': 'Lade die Falcon-App aus deinem App-Store.' },
 *
 * A key that a language lacks here falls back to the dictionary.
 */
export const THEME_TEXTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {};
