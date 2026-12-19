import { applyContentSecurityPolicy, contentSecurityPolicy } from './csp';
import { safeReturnPath, safeUrl } from './safe-url';

const PAGE = 'https://shop.example.com/';

describe('safeUrl', () => {
  it('keeps a web address, and a path of the page itself', () => {
    expect(safeUrl('https://example.com/terms', PAGE)).toBe('https://example.com/terms');
    expect(safeUrl('http://localhost:4311/pay/1', PAGE)).toBe('http://localhost:4311/pay/1');
    expect(safeUrl('icon.png', PAGE)).toBe('https://shop.example.com/icon.png');
  });

  it('drops an address that is no web address', () => {
    for (const address of [
      'javascript:alert(1)',
      'data:text/html,<script>1</script>',
      'vbscript:x',
      'file:///etc/passwd',
      '',
      null,
      undefined,
    ]) {
      expect(safeUrl(address, PAGE)).toBeNull();
    }
  });

  it('takes a mail address only where a link may write a mail', () => {
    expect(safeUrl('mailto:help@example.com', PAGE)).toBeNull();
    expect(safeUrl('mailto:help@example.com', PAGE, true)).toBe('mailto:help@example.com');
  });
});

describe('safeReturnPath', () => {
  it("keeps a path of the shop's own", () => {
    expect(safeReturnPath('/checkout/01a2?promo=WELCOME')).toBe('/checkout/01a2?promo=WELCOME');
    expect(safeReturnPath('/')).toBe('/');
  });

  it('turns anything that could lead elsewhere into the first page', () => {
    for (const value of ['https://evil.example.com', '//evil.example.com', '/\\evil.example.com', 'orders', '', null, undefined, 7, {}]) {
      expect(safeReturnPath(value)).toBe('/');
    }
  });
});

describe('contentSecurityPolicy', () => {
  it("allows the page's own files, and calls to the API and the sign-in only", () => {
    const policy = contentSecurityPolicy(PAGE, 'https://api.example.com', 'https://id.example.com/', null);
    expect(policy).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
        "connect-src 'self' https://api.example.com https://id.example.com; base-uri 'self'; form-action 'none'",
    );
    expect(policy).not.toContain('unsafe');
    expect(policy).not.toContain('*');
  });

  it("allows the icon's own site for pictures, and no other", () => {
    const policy = contentSecurityPolicy(
      PAGE,
      'https://api.example.com',
      'https://id.example.com/',
      'https://cdn.example.com/falcon/icon.png',
    );
    expect(policy).toContain("img-src 'self' https://cdn.example.com data:;");
  });

  it('names a site once, and not the page itself', () => {
    const policy = contentSecurityPolicy(PAGE, 'https://one.example.com/shop-api', 'https://one.example.com/id', `${PAGE}icon.png`);
    expect(policy).toContain("connect-src 'self' https://one.example.com;");
    expect(policy).toContain("img-src 'self' data:;");
  });

  it('leaves out an address that is no web address', () => {
    const policy = contentSecurityPolicy(PAGE, 'https://api.example.com', 'javascript:alert(1)', 'data:image/png;base64,AAAA');
    expect(policy).toContain("connect-src 'self' https://api.example.com;");
    expect(policy).toContain("img-src 'self' data:;");
  });
});

describe('applyContentSecurityPolicy', () => {
  it('puts the policy on the page once: a policy can only be narrowed, never taken back', () => {
    applyContentSecurityPolicy(document, "default-src 'none'");
    applyContentSecurityPolicy(document, "default-src 'self'");
    const metas = document.head.querySelectorAll<HTMLMetaElement>('meta[data-shop-csp]');
    expect(metas.length).toBe(1);
    expect(metas[0]?.httpEquiv).toBe('Content-Security-Policy');
    expect(metas[0]?.content).toBe("default-src 'none'");
    metas[0]?.remove();
  });
});
