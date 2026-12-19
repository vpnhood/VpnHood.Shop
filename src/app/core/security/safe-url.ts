/**
 * An address from the API, kept only when the page may use it: `https:` or `http:` (and `mailto:` where a link may
 * write a mail). Anything else, such as `javascript:`, is dropped.
 */
export function safeUrl(address: string | null | undefined, base: string, allowMail = false): string | null {
  if (!address) return null;
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  const allowed = url.protocol === 'https:' || url.protocol === 'http:' || (allowMail && url.protocol === 'mailto:');
  return allowed ? url.href : null;
}

/**
 * Where the sign-in comes back to: an address of this shop, as the router reads it (`/checkout/...`). Anything that
 * could lead to another site becomes the first page.
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string') return '/';
  // "//host" and "/\host" are other sites to a browser
  return /^\/(?![/\\])/.test(value) ? value : '/';
}
