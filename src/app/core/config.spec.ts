import { parseShopConfig } from './config';

const PAGE = 'https://shop.example.com/';

describe('parseShopConfig', () => {
  it('reads the API and the shop', () => {
    expect(parseShopConfig({ apiUrl: 'https://api.example.com', shopId: '0190f5a2-7c1e-7a3b-9d4e-2f6b8c1a5e70' }, PAGE)).toEqual({
      apiUrl: 'https://api.example.com',
      shopId: '0190f5a2-7c1e-7a3b-9d4e-2f6b8c1a5e70',
    });
  });

  it("takes the API without the slash at its end, with a path of its own, or on the page's own site", () => {
    expect(parseShopConfig({ apiUrl: 'https://api.example.com/', shopId: 'a' }, PAGE)?.apiUrl).toBe('https://api.example.com');
    expect(parseShopConfig({ apiUrl: 'https://example.com/seller/', shopId: 'a' }, PAGE)?.apiUrl).toBe('https://example.com/seller');
    expect(parseShopConfig({ apiUrl: '/', shopId: 'a' }, PAGE)?.apiUrl).toBe('https://shop.example.com');
  });

  it('has no configuration for a file that is not right', () => {
    for (const file of [
      null,
      'text',
      [],
      {},
      { apiUrl: 'https://api.example.com' },
      { shopId: 'a' },
      { apiUrl: 7, shopId: 'a' },
      { apiUrl: 'https://api.example.com', shopId: ' ' },
    ]) {
      expect(parseShopConfig(file, PAGE)).toBeNull();
    }
  });

  it('takes a web address only', () => {
    expect(parseShopConfig({ apiUrl: 'javascript:alert(1)', shopId: 'a' }, PAGE)).toBeNull();
    expect(parseShopConfig({ apiUrl: 'ftp://example.com', shopId: 'a' }, PAGE)).toBeNull();
  });
});
