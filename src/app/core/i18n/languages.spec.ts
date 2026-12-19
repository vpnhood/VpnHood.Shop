import { LANGUAGES, localized, pickLanguage } from './languages';

describe('the languages', () => {
  it('are the thirteen, two of them right to left', () => {
    expect(LANGUAGES.map((language) => language.code)).toEqual([
      'en',
      'ar',
      'de',
      'es',
      'fa',
      'fr',
      'hi',
      'it',
      'pt',
      'pt-BR',
      'ru',
      'tr',
      'zh',
    ]);
    expect(LANGUAGES.filter((language) => language.rtl).map((language) => language.code)).toEqual(['ar', 'fa']);
  });
});

describe('pickLanguage', () => {
  it('takes the first candidate the shop has a language for', () => {
    expect(pickLanguage([null, 'xx', 'de-AT', 'fr']).code).toBe('de');
    expect(pickLanguage(['fa']).code).toBe('fa');
  });

  it('tells Brazil from Portugal, and takes any other region as its language', () => {
    expect(pickLanguage(['pt-BR']).code).toBe('pt-BR');
    expect(pickLanguage(['pt_PT']).code).toBe('pt');
    expect(pickLanguage(['zh-TW']).code).toBe('zh');
    expect(pickLanguage(['FA-ir']).code).toBe('fa');
  });

  it('is English where none fits', () => {
    expect(pickLanguage([]).code).toBe('en');
    expect(pickLanguage(['xx', '', undefined, null]).code).toBe('en');
  });
});

describe('localized', () => {
  const translations = { fa: 'ویژه', pt: 'Prémio', 'pt-BR': 'Prêmio', de: '  ' };

  it("shows the page's language where the text has it", () => {
    expect(localized('Premium', translations, 'fa')).toBe('ویژه');
    expect(localized('Premium', translations, 'pt-BR')).toBe('Prêmio');
    expect(localized('Premium', translations, 'pt')).toBe('Prémio');
  });

  it('falls to the language without its region, then to the text itself', () => {
    expect(localized('Premium', { pt: 'Prémio' }, 'pt-BR')).toBe('Prémio');
    expect(localized('Premium', translations, 'ru')).toBe('Premium');
    expect(localized('Premium', {}, 'fa')).toBe('Premium');
    expect(localized('Premium', null, 'fa')).toBe('Premium');
  });

  it('takes an empty translation as none', () => {
    expect(localized('Premium', translations, 'de')).toBe('Premium');
  });

  it('keeps a missing text missing', () => {
    expect(localized(null, translations, 'fa')).toBe('ویژه');
    expect(localized(null, {}, 'fa')).toBeNull();
  });
});
