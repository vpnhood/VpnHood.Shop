import { HttpErrorResponse, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { Quote, QuoteRequest, Shop } from '../api/models';
import { SHOP_CONFIG } from '../config';
import { Notice } from '../notice';
import { SHOP_PREVIEW } from './shop-preview';

/**
 * A preview's customer API: the shop that the preview was told to show, and a price worked out from it. No call of a
 * preview leaves the page; what the preview has no answer for is not there (404).
 */
export const previewBackend: HttpInterceptorFn = (request, next) => {
  const preview = inject(SHOP_PREVIEW);
  const config = inject(SHOP_CONFIG);
  if (!preview || !config) return next(request);

  const base = `${config.apiUrl}/api/shops/${encodeURIComponent(config.shopId)}`;
  // what asks for anything else is answered here too, with nothing: no page of a preview decides what leaves it
  if (!request.url.startsWith(base)) return notThere(request);

  const path = request.url.slice(base.length);
  // a preview knows no promotion code: it says so, rather than that the code is not known
  if (path === '/quote' && (request.body as QuoteRequest | null)?.promotionCode) inject(Notice).note.set('preview.no_code');
  const answer = answerOf(request, path, preview.shop);
  return answer === undefined ? notThere(request) : of(new HttpResponse({ status: 200, url: request.url, body: answer }));
};

function notThere(request: HttpRequest<unknown>): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status: 404, url: request.url, error: { status: 404, code: 'preview-only' } }));
}

function answerOf(request: HttpRequest<unknown>, path: string, shop: unknown): unknown {
  if (request.method === 'GET' && path === '') return shop ?? undefined;
  if (request.method === 'POST' && path === '/quote') return quoteOf(shop as Shop | null, request.body as QuoteRequest) ?? undefined;
  return undefined;
}

/** What a term costs, as the shop that is shown has it. A promotion code changes nothing of it: a preview knows none. */
export function quoteOf(shop: Shop | null, request: QuoteRequest): Quote | null {
  for (const product of shop?.products ?? []) {
    const term = product.terms.find((candidate) => candidate.termId === request.termId);
    const price = term?.prices.find((candidate) => candidate.currency === request.currency);
    if (!term || !price) continue;
    return {
      ...price,
      months: price.months ?? term.months,
      canAutoRenew: product.canAutoRenew,
      promotionId: null,
      codeOutcome: null,
    };
  }
  return null;
}
