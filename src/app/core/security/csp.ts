import { safeUrl } from './safe-url';

/**
 * The page's Content-Security-Policy, once the shop is known: the page's own files, and calls to the API and the
 * sign-in service only. `index.html` holds the part that needs no configuration; a browser applies both, so this one
 * can only narrow it.
 */
export function contentSecurityPolicy(pageUrl: string, apiUrl: string, signInIssuer: string, iconUrl: string | null): string {
  const page = new URL(pageUrl).origin;
  const origins = (...addresses: (string | null)[]): string => {
    const found = new Set<string>();
    for (const address of addresses) {
      const safe = safeUrl(address, pageUrl);
      const origin = safe ? new URL(safe).origin : null;
      if (origin && origin !== page) found.add(origin);
    }
    return ["'self'", ...found].join(' ');
  };

  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    // data: is the mark the page draws for a shop without an icon
    `img-src ${origins(iconUrl)} data:`,
    `connect-src ${origins(apiUrl, signInIssuer)}`,
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

/** Puts the policy on the page. A policy can't be taken back or widened, so this happens once, when the shop is known. */
export function applyContentSecurityPolicy(document: Document, policy: string): void {
  if (document.head.querySelector('meta[data-shop-csp]')) return;
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = policy;
  meta.setAttribute('data-shop-csp', '');
  document.head.append(meta);
}
