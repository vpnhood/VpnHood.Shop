import ar from '../../../dictionary/ar.json';
import de from '../../../dictionary/de.json';
import en from '../../../dictionary/en.json';
import es from '../../../dictionary/es.json';
import fa from '../../../dictionary/fa.json';
import fr from '../../../dictionary/fr.json';
import hi from '../../../dictionary/hi.json';
import it_ from '../../../dictionary/it.json';
import ptBR from '../../../dictionary/pt-BR.json';
import pt from '../../../dictionary/pt.json';
import ru from '../../../dictionary/ru.json';
import tr from '../../../dictionary/tr.json';
import zh from '../../../dictionary/zh.json';
import { LANGUAGES } from './languages';

type Words = Record<string, string>;

const english: Words = en;
const others: Record<string, Words> = { ar, de, es, fa, fr, hi, it: it_, pt, 'pt-BR': ptBR, ru, tr, zh };

/** The values a text takes: `{price}` gives "price". */
const fields = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '').sort();

describe('the dictionaries', () => {
  it('are one for each language of the menu', () => {
    expect(['en', ...Object.keys(others)].sort()).toEqual(LANGUAGES.map((language) => language.code).sort());
  });

  it('have an English text for every key, and no empty one', () => {
    for (const [key, text] of Object.entries(english)) expect(text.trim(), key).not.toBe('');
  });

  // English fills what a language lacks, so a language may be short; it may not be wrong.
  for (const [code, words] of Object.entries(others)) {
    it(`${code}: every text is one English has, with the same values`, () => {
      for (const [key, text] of Object.entries(words)) {
        expect(english[key], `${code}: "${key}" is not a key of en.json`).toBeDefined();
        expect(fields(text), `${code}: "${key}" takes other values than the English text`).toEqual(fields(english[key] ?? ''));
      }
    });
  }

  it('the test lines the browser walk uses are right in the same way', async () => {
    const fixture: Words = (await import('../../../../tools/fixtures/fa.json')).default;
    for (const [key, text] of Object.entries(fixture)) {
      expect(english[key], `"${key}" is not a key of en.json`).toBeDefined();
      expect(fields(text), key).toEqual(fields(english[key] ?? ''));
    }
  });
});
