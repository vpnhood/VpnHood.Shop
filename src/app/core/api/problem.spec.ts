import { HttpErrorResponse } from '@angular/common/http';
import { readProblem } from './problem';

describe('readProblem', () => {
  it("reads a refusal's status and code", () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: { status: 409, code: 'order-price-changed', detail: 'The price is 5 USD now.' },
    });
    expect(readProblem(error)).toEqual({ status: 409, code: 'order-price-changed' });
  });

  it('reads a refusal that came as text', () => {
    const error = new HttpErrorResponse({ status: 404, error: '{"status":404,"code":"shop-not-found"}' });
    expect(readProblem(error)).toEqual({ status: 404, code: 'shop-not-found' });
  });

  it('has no code for an answer that names none', () => {
    expect(readProblem(new HttpErrorResponse({ status: 503, error: 'Service Unavailable' }))).toEqual({ status: 503, code: null });
    expect(readProblem(new HttpErrorResponse({ status: 500, error: { code: 7 } }))).toEqual({ status: 500, code: null });
    expect(readProblem(new HttpErrorResponse({ status: 401, error: null }))).toEqual({ status: 401, code: null });
  });

  it('counts anything else as no answer', () => {
    expect(readProblem(new HttpErrorResponse({ status: 0 }))).toEqual({ status: 0, code: null });
    expect(readProblem(new Error('the wait ran out'))).toEqual({ status: 0, code: null });
    expect(readProblem(undefined)).toEqual({ status: 0, code: null });
  });
});
