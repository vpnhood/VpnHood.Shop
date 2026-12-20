import { safeUrl } from '../security/safe-url';

/**
 * The payment service's page, safe to send the customer to, in the shop's language: its link takes the language as `lang`,
 * which the page shows itself in where it has it (owner, 2026-12-20: "all of our service should pass lang and theme when
 * calling paymenthood"). No look goes with it: the shop has none of its own and follows the device, as the page then does.
 */
export function paymentPage(address: string | null | undefined, base: string, language: string): string | null {
  const page = safeUrl(address, base);
  if (!page) return null;
  const url = new URL(page);
  url.searchParams.set('lang', language);
  return url.href;
}
