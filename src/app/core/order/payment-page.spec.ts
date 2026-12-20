import { paymentPage } from './payment-page';

describe('paymentPage', () => {
  const base = 'https://shop.example.com/';

  it("adds the shop's language to the payment service's link", () => {
    expect(paymentPage('https://pay.example.com/s/abc?x=1', base, 'pt-BR')).toBe('https://pay.example.com/s/abc?x=1&lang=pt-BR');
    expect(paymentPage('https://pay.example.com/s/abc', base, 'fa')).toBe('https://pay.example.com/s/abc?lang=fa');
  });

  it('takes the language over one the link names', () => {
    expect(paymentPage('https://pay.example.com/s/abc?lang=en', base, 'de')).toBe('https://pay.example.com/s/abc?lang=de');
  });

  it('sends nowhere unsafe', () => {
    expect(paymentPage('javascript:alert(1)', base, 'en')).toBeNull();
    expect(paymentPage(null, base, 'en')).toBeNull();
  });
});
