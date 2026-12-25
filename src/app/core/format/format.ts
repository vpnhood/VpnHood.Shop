import { PriceFacts } from '../api/models';

// Making a formatter is slow on a phone, and a page asks for the same few again and again.
const formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();

function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat>(key: string, make: () => T): T {
  let formatter = formatters.get(key) as T | undefined;
  if (!formatter) {
    formatter = make();
    formatters.set(key, formatter);
  }
  return formatter;
}

/** An amount with its currency, as the locale writes it: the currency's sign and its own decimals. */
export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return cached(`money|${locale}|${currency}`, () => new Intl.NumberFormat(locale, { style: 'currency', currency })).format(amount);
  } catch {
    // a currency code the browser does not take
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** A term's length, such as "1 month" or "12 months", with the locale's own plural. */
export function formatMonths(months: number, locale: string): string {
  return cached(`months|${locale}`, () => new Intl.NumberFormat(locale, { style: 'unit', unit: 'month', unitDisplay: 'long' })).format(
    months,
  );
}

export function formatNumber(value: number, locale: string): string {
  return cached(`number|${locale}`, () => new Intl.NumberFormat(locale)).format(value);
}

/** A whole number of per cent, as the locale writes it: "44%", "44 %", "%44". */
export function formatPercent(percent: number, locale: string): string {
  return cached(`percent|${locale}`, () => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })).format(
    percent / 100,
  );
}

/** A file's size in whole megabytes, as "146 MB", or in kilobytes below one: never torn apart at the end of a line. */
export function formatFileSize(bytes: number, locale: string): string {
  const unit = bytes < 1_000_000 ? 'kilobyte' : 'megabyte';
  const count = Math.max(Math.round(bytes / (unit === 'kilobyte' ? 1000 : 1_000_000)), 1);
  const size = cached(`size|${unit}|${locale}`, () => new Intl.NumberFormat(locale, { style: 'unit', unit })).format(count);
  return size.replaceAll(' ', '\u00a0');
}

/** A day, long ("December 19, 2026") or medium ("Dec 19, 2026"); empty for a time that is not one. */
export function formatDate(time: string, locale: string, style: 'long' | 'medium' = 'long'): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  return cached(`date|${locale}|${style}`, () => new Intl.DateTimeFormat(locale, { dateStyle: style })).format(date);
}

/** A day and its time, as "Dec 19, 2026, 1:24 AM"; empty for a time that is not one. */
export function formatDateTime(time: string, locale: string): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  return cached(`time|${locale}`, () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })).format(date);
}

/**
 * A premium code in groups of four, as it is read and typed: "1234 5678 9012 3456 7890". Spaces a code came with are
 * dropped first.
 */
export function codeGroups(code: string): string[] {
  return code.replace(/\s+/g, '').match(/.{1,4}/g) ?? [];
}

/**
 * The price to strike through beside a price: the lowest price of the 30 days before a reduction announced to
 * everyone, else the list price. Null when the customer pays no less than it.
 */
export function strikePrice(facts: Pick<PriceFacts, 'price' | 'listPrice' | 'priorPrice'>): number | null {
  const reference = facts.priorPrice ?? facts.listPrice;
  return reference > facts.price ? reference : null;
}
