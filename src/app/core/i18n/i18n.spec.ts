import { TestBed } from '@angular/core/testing';
import { readDesign } from '../design/design';
import { SHOP_DESIGN } from '../design/design-store';
import { I18n, WordKey } from './i18n';

/** The dictionaries a test serves: by language code, as the files in `dictionary/` would hold them. */
function serveDictionaries(dictionaries: Record<string, unknown>, delays: Record<string, number> = {}): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address: URL | string) => {
      const code = /dictionary\/([\w-]+)\.json/.exec(String(address))?.[1] ?? '';
      if (delays[code]) await new Promise((done) => setTimeout(done, delays[code]));
      if (!(code in dictionaries)) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => dictionaries[code] };
    }),
  );
}

function browserSpeaks(...languages: string[]): void {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
}

describe('I18n', () => {
  let i18n: I18n;

  beforeEach(() => {
    localStorage.clear();
    serveDictionaries({ fa: { 'plans.choose': 'انتخاب', 'checkout.pay': 'پرداخت {price}' }, de: {} });
    browserSpeaks('en-US');
    i18n = TestBed.inject(I18n);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('the choice of the language', () => {
    it("is the customer's own choice first", async () => {
      localStorage.setItem('shop.language', 'fa');
      browserSpeaks('de-DE', 'en');
      await i18n.start();
      expect(i18n.language().code).toBe('fa');
    });

    it("is the browser's language where the customer chose none", async () => {
      browserSpeaks('xx', 'fa-IR', 'en');
      await i18n.start();
      expect(i18n.language().code).toBe('fa');
    });

    it("is English where the browser speaks none of the shop's languages", async () => {
      browserSpeaks('xx-YY');
      await i18n.start();
      expect(i18n.language().code).toBe('en');
    });

    /** The page as it starts in a shop whose design names a first language. */
    const startIn = async (first: string): Promise<I18n> => {
      TestBed.resetTestingModule();
      const design = readDesign({ format: 1, settings: { 'languages.first': first } });
      TestBed.configureTestingModule({ providers: [{ provide: SHOP_DESIGN, useValue: design }] });
      const own = TestBed.inject(I18n);
      await own.start();
      return own;
    };

    it("is the shop's own first language for a visitor whose first language it does not speak, whatever else their browser lists", async () => {
      // a browser lists English after nearly every language, whoever reads it or not
      browserSpeaks('ku', 'en-US', 'en');
      expect((await startIn('fa')).language().code).toBe('fa');
      browserSpeaks('xx-YY');
      expect((await startIn('de')).language().code).toBe('de');
    });

    it("stays the visitor's own first language where the shop speaks it, and their own choice before all", async () => {
      browserSpeaks('de-DE', 'en');
      expect((await startIn('fa')).language().code).toBe('de');
      localStorage.setItem('shop.language', 'de');
      browserSpeaks('ku', 'en');
      expect((await startIn('fa')).language().code).toBe('de');
    });

    it("goes by the browser's whole list, then English, in a shop that names no first language", async () => {
      browserSpeaks('ku', 'fa-IR', 'en');
      expect((await startIn('auto')).language().code).toBe('fa');
      browserSpeaks('ku');
      expect((await startIn('auto')).language().code).toBe('en');
    });

    it('is kept only when the customer chose it', async () => {
      await i18n.use('fa');
      expect(localStorage.getItem('shop.language')).toBeNull();
      await i18n.use('fa', true);
      expect(localStorage.getItem('shop.language')).toBe('fa');
    });

    it('keeps the last choice when an earlier language arrives later', async () => {
      serveDictionaries({ fa: { 'plans.choose': 'انتخاب' }, de: {} }, { fa: 30 });
      const persian = i18n.use('fa', true);
      const german = i18n.use('de', true);
      await Promise.all([persian, german]);
      expect(i18n.language().code).toBe('de');
      expect(document.documentElement.dir).toBe('ltr');
      expect(localStorage.getItem('shop.language')).toBe('de');
    });
  });

  describe('the words', () => {
    it("are the language's own where it has them", async () => {
      await i18n.use('fa');
      expect(i18n.t('plans.choose')).toBe('انتخاب');
    });

    it('fall back to English for a key the language lacks', async () => {
      await i18n.use('de');
      expect(i18n.t('plans.best_value')).toBe('Best value');
    });

    it('keep an English text one left-to-right piece in a right-to-left page', async () => {
      await i18n.use('fa');
      // without it, the full stop of an English sentence stands at the wrong end
      expect(i18n.t('plans.pay_once')).toBe('\u2066You pay once. Nothing renews by itself.\u2069');
      expect(i18n.t('plans.choose')).toBe('انتخاب');
    });

    it("are all English for a language without words yet, in that language's formats", async () => {
      await i18n.use('de');
      expect(i18n.language().code).toBe('de');
      expect(i18n.t('plans.choose')).toBe('Choose');
      expect(i18n.months(12)).toBe('12 Monate');
    });

    it('stay English, left to right, when a dictionary does not arrive', async () => {
      await i18n.use('ru');
      expect(i18n.language().code).toBe('en');
      expect(document.documentElement.dir).toBe('ltr');
      expect(i18n.t('plans.choose')).toBe('Choose');
    });

    it('show the key for a text no dictionary has', () => {
      expect(i18n.t('no.such_key' as WordKey)).toBe('no.such_key');
    });

    it('take values by name, and leave a field without a value as it is', () => {
      expect(i18n.t('checkout.pay', { price: '$4.00' })).toBe('Pay $4.00');
      expect(i18n.t('checkout.pay', {})).toBe('Pay {price}');
    });

    it("come in two pieces around a value that the page sets apart, in each language's own order", async () => {
      expect(i18n.around('checkout.pay', 'price')).toEqual({ before: 'Pay ', after: '' });
      expect(i18n.around('plans.per_month', 'price')).toEqual({ before: '', after: ' a month' });
      await i18n.use('fa');
      expect(i18n.around('checkout.pay', 'price')).toEqual({ before: 'پرداخت ', after: '' });
      // a text without the value is all before it
      expect(i18n.around('plans.choose', 'price')).toEqual({ before: 'انتخاب', after: '' });
    });

    it('write per cent as the language does', async () => {
      expect(i18n.percent(44)).toBe('44%');
      await i18n.use('de');
      expect(i18n.percent(44)).toBe('44\u00a0%');
    });

    it('skip what in a dictionary is not a text', async () => {
      serveDictionaries({ de: { 'plans.choose': 7, 'plans.best_value': 'Bester Preis' } });
      await i18n.use('de');
      expect(i18n.t('plans.choose')).toBe('Choose');
      expect(i18n.t('plans.best_value')).toBe('Bester Preis');
    });
  });

  describe('the direction', () => {
    it('turns the page right to left for Persian and Arabic, and back', async () => {
      await i18n.use('fa');
      expect(document.documentElement.dir).toBe('rtl');
      expect(document.documentElement.lang).toBe('fa');
      await i18n.use('en');
      expect(document.documentElement.dir).toBe('ltr');
      expect(document.documentElement.lang).toBe('en');
    });

    it('keeps a price one left-to-right piece inside a right-to-left sentence', async () => {
      expect(i18n.money(4, 'USD')).toBe('$4.00');
      await i18n.use('fa');
      const price = i18n.money(4, 'USD');
      expect(price.codePointAt(0)).toBe(0x2066);
      expect(price.codePointAt(price.length - 1)).toBe(0x2069);
      expect(i18n.t('checkout.pay', { price })).toBe(`پرداخت ${price}`);
    });
  });

  describe("the API's own texts", () => {
    it("show in the page's language where they have a translation", async () => {
      expect(i18n.pick('Premium', { fa: 'ویژه' })).toBe('Premium');
      await i18n.use('fa');
      // in a right-to-left page each keeps the direction of its own letters
      expect(i18n.pick('Premium', { fa: 'ویژه' })).toBe('\u2068ویژه\u2069');
      expect(i18n.pick('Premium', {})).toBe('\u2068Premium\u2069');
    });
  });
});
