/**
 * A value of the address as one text. A link that names a value twice (`?promo=A&promo=B`) hands a page both, as a list:
 * the first one counts, and nothing for what is no text at all.
 */
export function firstText(value: unknown): string | undefined {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : undefined;
}
