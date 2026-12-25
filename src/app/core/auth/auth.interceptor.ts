import { HttpErrorResponse, HttpEvent, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, catchError, from, switchMap, throwError } from 'rxjs';
import { readProblem } from '../api/problem';
import { CALLER } from '../api/shop-api';
import { AuthService, SignInNeeded } from './auth';

const withToken = (request: HttpRequest<unknown>, token: string): HttpRequest<unknown> =>
  request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

const isUnauthorized = (error: unknown): boolean => error instanceof HttpErrorResponse && error.status === 401;

/** The shop says it was never told about this sign-in. */
const isNotTold = (error: unknown): boolean => readProblem(error).code === 'customer-not-found';

/**
 * Puts the customer's access token on the calls that take one. A 401 gets one quiet renewal and one more try; when
 * that fails too, a call that needs the customer leads to the sign-in page and back to this page, and a call open
 * to anyone goes on without a token. A shop that does not know the sign-in yet is told, and the call goes again.
 * A call that the page makes by itself is tried once.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const caller = request.context.get(CALLER);
  if (caller === 'anyone') return next(request);

  const auth = inject(AuthService);

  // what the page asks for by itself leads nobody away: a sign-in that has run out is for the next call that is waited for
  if (caller === 'background') {
    return from(auth.accessToken()).pipe(
      switchMap((token) => (token ? next(withToken(request, token)) : throwError(() => new SignInNeeded()))),
    );
  }

  const withoutSignIn = (): Observable<HttpEvent<unknown>> => {
    if (caller === 'visitor') return from(auth.drop()).pipe(switchMap(() => next(request)));
    // ends only when the visitor comes back without having signed in
    return from(auth.signInAgain()).pipe(switchMap(() => throwError(() => new SignInNeeded())));
  };

  return from(auth.accessToken()).pipe(
    switchMap((token) => {
      if (!token) return caller === 'visitor' ? next(request) : withoutSignIn();

      return next(withToken(request, token)).pipe(
        catchError((error: unknown) => {
          if (isNotTold(error)) {
            // A shop that refuses to be told (the sign-in is too old for it) needs a new sign-in; no answer at
            // all is for the page to say.
            const told = auth.tellShop().then(
              () => true,
              (refusal: unknown) => {
                if (readProblem(refusal).status === 0) throw refusal;
                return false;
              },
            );
            return from(told).pipe(switchMap((done) => (done ? next(withToken(request, token)) : withoutSignIn())));
          }
          if (!isUnauthorized(error)) return throwError(() => error);
          return from(auth.renew()).pipe(
            switchMap((fresh) => (fresh ? next(withToken(request, fresh)) : withoutSignIn())),
            catchError((again: unknown) => (isUnauthorized(again) ? withoutSignIn() : throwError(() => again))),
          );
        }),
      );
    }),
  );
};
