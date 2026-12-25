import { HttpClient, HttpContext, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { CALLER, Caller } from '../api/shop-api';
import { AuthService, SignInNeeded } from './auth';
import { authInterceptor } from './auth.interceptor';

const ADDRESS = 'https://api.example.com/api/shops/1/orders';

describe('authInterceptor', () => {
  let http: HttpClient;
  let api: HttpTestingController;
  let auth: {
    accessToken: ReturnType<typeof vi.fn>;
    renew: ReturnType<typeof vi.fn>;
    signInAgain: ReturnType<typeof vi.fn>;
    drop: ReturnType<typeof vi.fn>;
    tellShop: ReturnType<typeof vi.fn>;
  };

  /** A call as the shop's API makes it; its outcome is kept, so a test can look at it later. */
  const call = (caller: Caller) => {
    const outcome: { answer?: unknown; error?: unknown } = {};
    firstValueFrom(http.get(ADDRESS, { context: new HttpContext().set(CALLER, caller) })).then(
      (answer) => (outcome.answer = answer),
      (error: unknown) => (outcome.error = error),
    );
    return outcome;
  };

  /** Lets the promises the interceptor waits on settle. */
  const settle = () => new Promise((done) => setTimeout(done));

  const tokenOf = (request: { request: { headers: { get(name: string): string | null } } }) => request.request.headers.get('Authorization');

  beforeEach(() => {
    auth = {
      accessToken: vi.fn(async () => 'token-1'),
      renew: vi.fn(async () => 'token-2'),
      // the browser leaves for the sign-in page: the promise stays open
      signInAgain: vi.fn(() => new Promise<void>(() => undefined)),
      drop: vi.fn(async () => undefined),
      tellShop: vi.fn(async () => undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
      ],
    });
    http = TestBed.inject(HttpClient);
    api = TestBed.inject(HttpTestingController);
  });

  afterEach(() => api.verify());

  it('sends a call open to anyone without a token, and without a look at the sign-in', async () => {
    const outcome = call('anyone');
    const request = api.expectOne(ADDRESS);
    expect(tokenOf(request)).toBeNull();
    request.flush({ ok: true });
    await settle();
    expect(outcome.answer).toEqual({ ok: true });
    expect(auth.accessToken).not.toHaveBeenCalled();
  });

  it("puts the customer's token on the customer's calls", async () => {
    const outcome = call('customer');
    await settle();
    const request = api.expectOne(ADDRESS);
    expect(tokenOf(request)).toBe('Bearer token-1');
    request.flush([]);
    await settle();
    expect(outcome.answer).toEqual([]);
  });

  it("sends a visitor's call with a token when there is one, and without when there is none", async () => {
    call('visitor');
    await settle();
    expect(tokenOf(api.expectOne(ADDRESS))).toBe('Bearer token-1');

    auth.accessToken.mockResolvedValue(null);
    call('visitor');
    await settle();
    expect(tokenOf(api.expectOne(ADDRESS))).toBeNull();
    expect(auth.signInAgain).not.toHaveBeenCalled();
  });

  it('leads a visitor to the sign-in page when the call needs the customer', async () => {
    auth.accessToken.mockResolvedValue(null);
    const outcome = call('customer');
    await settle();
    api.expectNone(ADDRESS);
    expect(auth.signInAgain).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({});
  });

  it('says that the sign-in is needed when the visitor comes back without it', async () => {
    auth.accessToken.mockResolvedValue(null);
    auth.signInAgain.mockResolvedValue(undefined);
    const outcome = call('customer');
    await settle();
    expect(outcome.error).toBeInstanceOf(SignInNeeded);
  });

  it('renews the token once after a 401, quietly, and tries again', async () => {
    const outcome = call('customer');
    await settle();
    api.expectOne(ADDRESS).flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    const second = api.expectOne(ADDRESS);
    expect(tokenOf(second)).toBe('Bearer token-2');
    second.flush([1]);
    await settle();
    expect(outcome.answer).toEqual([1]);
    expect(auth.renew).toHaveBeenCalledTimes(1);
    expect(auth.signInAgain).not.toHaveBeenCalled();
  });

  it("leads to the sign-in page when the token can't be renewed", async () => {
    auth.renew.mockResolvedValue(null);
    call('customer');
    await settle();
    api.expectOne(ADDRESS).flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    api.expectNone(ADDRESS);
    expect(auth.signInAgain).toHaveBeenCalledTimes(1);
  });

  it('leads to the sign-in page when the renewed token is refused too', async () => {
    call('customer');
    await settle();
    api.expectOne(ADDRESS).flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    api.expectOne(ADDRESS).flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    api.expectNone(ADDRESS);
    expect(auth.renew).toHaveBeenCalledTimes(1);
    expect(auth.signInAgain).toHaveBeenCalledTimes(1);
  });

  it('goes on without a token when a call open to anyone had one that has run out', async () => {
    auth.renew.mockResolvedValue(null);
    const outcome = call('visitor');
    await settle();
    api.expectOne(ADDRESS).flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    const anonymous = api.expectOne(ADDRESS);
    expect(tokenOf(anonymous)).toBeNull();
    anonymous.flush({ price: 5 });
    await settle();
    expect(outcome.answer).toEqual({ price: 5 });
    expect(auth.drop).toHaveBeenCalledTimes(1);
    expect(auth.signInAgain).not.toHaveBeenCalled();
  });

  it('tells a shop that does not know the sign-in yet, and makes the call again', async () => {
    const outcome = call('customer');
    await settle();
    api.expectOne(ADDRESS).flush({ status: 404, code: 'customer-not-found' }, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(auth.tellShop).toHaveBeenCalledTimes(1);
    const second = api.expectOne(ADDRESS);
    expect(tokenOf(second)).toBe('Bearer token-1');
    second.flush([2]);
    await settle();
    expect(outcome.answer).toEqual([2]);
  });

  it('leads to the sign-in page when the shop refuses to be told', async () => {
    auth.tellShop.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { status: 400, code: 'sign-in-invalid' } }));
    call('customer');
    await settle();
    api.expectOne(ADDRESS).flush({ status: 404, code: 'customer-not-found' }, { status: 404, statusText: 'Not Found' });
    await settle();
    api.expectNone(ADDRESS);
    expect(auth.signInAgain).toHaveBeenCalledTimes(1);
  });

  it('lets a call that nobody waits for fail, and leaves the sign-in as it is', async () => {
    const outcome = call('background');
    await settle();
    const request = api.expectOne(ADDRESS);
    expect(tokenOf(request)).toBe('Bearer token-1');
    request.flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(outcome.error).toMatchObject({ status: 401 });

    auth.accessToken.mockResolvedValue(null);
    const second = call('background');
    await settle();
    api.expectNone(ADDRESS);
    expect(second.error).toBeInstanceOf(SignInNeeded);
    for (const step of [auth.renew, auth.signInAgain, auth.drop, auth.tellShop]) expect(step).not.toHaveBeenCalled();
  });

  it('leaves every other refusal to the page that made the call', async () => {
    const outcome = call('customer');
    await settle();
    api.expectOne(ADDRESS).flush({ status: 409, code: 'order-price-changed' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(outcome.error).toMatchObject({ status: 409, error: { code: 'order-price-changed' } });
    expect(auth.renew).not.toHaveBeenCalled();
  });
});
