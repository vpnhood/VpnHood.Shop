import { HttpErrorResponse } from '@angular/common/http';

/** Why a call failed: the API's refusal by its code, or no answer at all. */
export interface ApiProblem {
  /** The HTTP status; 0 when no answer came (the network, a wait that ran out). */
  readonly status: number;
  /** The refusal's code, such as `order-price-changed`; null when the answer names none. */
  readonly code: string | null;
}

/** Reads whatever a call failed with. A page shows its own words for a code, never the API's `detail`. */
export function readProblem(error: unknown): ApiProblem {
  if (error instanceof HttpErrorResponse) return { status: error.status, code: codeOf(error.error) };
  return { status: 0, code: null };
}

function codeOf(body: unknown): string | null {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (typeof value !== 'object' || value === null) return null;
  const code = (value as Record<string, unknown>)['code'];
  return typeof code === 'string' ? code : null;
}
