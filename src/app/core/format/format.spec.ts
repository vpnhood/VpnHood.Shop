import { codeGroups, formatDate, formatMoney, formatMonths, formatNumber, strikePrice } from './format';

describe('formatMoney', () => {
  it("writes an amount with its currency's sign and decimals", () => {
    expect(formatMoney(4, 'USD', 'en')).toBe('$4.00');
    expect(formatMoney(33.6, 'USD', 'en')).toBe('$33.60');
    expect(formatMoney(4.6, 'EUR', 'en')).toBe('€4.60');
    expect(formatMoney(1000, 'JPY', 'en')).toBe('¥1,000');
  });

  it("writes it as the page's language does", () => {
    // German sets the sign after the amount, with a space that does not break
    expect(formatMoney(1234.5, 'EUR', 'de')).toBe('1.234,50\u00a0€');
    expect(formatMoney(4, 'USD', 'fa')).toContain('۴٫۰۰');
  });

  it('still shows an amount for a currency the browser does not take', () => {
    expect(formatMoney(4, 'not-a-code', 'en')).toBe('4.00 not-a-code');
  });
});

describe('formatMonths', () => {
  it("names a term's length with the language's own plural", () => {
    expect(formatMonths(1, 'en')).toBe('1 month');
    expect(formatMonths(12, 'en')).toBe('12 months');
    expect(formatMonths(1, 'de')).toBe('1 Monat');
    expect(formatMonths(12, 'fa')).toBe('۱۲ ماه');
    expect(formatMonths(3, 'ru')).toBe('3 месяца');
  });
});

describe('formatNumber and formatDate', () => {
  it("write in the language's own digits and calendar", () => {
    expect(formatNumber(3, 'en')).toBe('3');
    expect(formatNumber(3, 'fa')).toBe('۳');
    expect(formatDate('2026-12-19T12:00:00Z', 'en')).toBe('December 19, 2026');
    expect(formatDate('2026-12-19T12:00:00Z', 'en', 'medium')).toBe('Dec 19, 2026');
    expect(formatDate('2026-12-19T12:00:00Z', 'fa')).toContain('۱۴۰۵');
  });

  it('show nothing for a time that is not one', () => {
    expect(formatDate('soon', 'en')).toBe('');
  });
});

describe('codeGroups', () => {
  it('shows the 20 digits in groups of four', () => {
    expect(codeGroups('12345678901234567890')).toEqual(['1234', '5678', '9012', '3456', '7890']);
  });

  it('drops the spaces a code came with', () => {
    expect(codeGroups(' 1234 5678\n9012 3456 7890 ')).toEqual(['1234', '5678', '9012', '3456', '7890']);
  });

  it('keeps every digit of a code of another length', () => {
    expect(codeGroups('1234567890')).toEqual(['1234', '5678', '90']);
    expect(codeGroups('')).toEqual([]);
  });
});

describe('strikePrice', () => {
  it('is the list price when the customer pays less', () => {
    expect(strikePrice({ price: 4, listPrice: 5, priorPrice: null })).toBe(5);
  });

  it('is the lowest price of the 30 days before, for a reduction announced to everyone', () => {
    expect(strikePrice({ price: 4, listPrice: 5, priorPrice: 4.5 })).toBe(4.5);
  });

  it('is none when the price is no reduction', () => {
    expect(strikePrice({ price: 5, listPrice: 5, priorPrice: null })).toBeNull();
    expect(strikePrice({ price: 4, listPrice: 5, priorPrice: 4 })).toBeNull();
    expect(strikePrice({ price: 4, listPrice: 5, priorPrice: 3.5 })).toBeNull();
  });
});
