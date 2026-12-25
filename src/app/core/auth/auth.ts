import { Location } from '@angular/common';
import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import type { UserManager } from 'oidc-client-ts';
import { Customer } from '../api/models';
import { readProblem } from '../api/problem';
import { ShopApi } from '../api/shop-api';
import { I18n } from '../i18n/i18n';
import { Notice } from '../notice';
import { SHOP_PREVIEW } from '../preview/shop-preview';
import { safeReturnPath } from '../security/safe-url';
import { ShopStore } from '../shop/shop-store';
import { readStored, store } from '../util/storage';

/** The addresses the sign-in service sends the browser back to. A shop registers them there. */
export const SIGN_IN_CALLBACK = 'auth/callback';
export const SIGNED_OUT = 'auth/signed-out';

/** The address that starts a sign-in by itself, registered there too. */
export const SIGN_IN_START = 'auth/sign-in';

/** Who is signed in, for the top bar. Kept with the tokens: in the tab. */
const CUSTOMER_KEY = 'shop.customer';

/** A token that ends sooner than this is renewed before a call uses it. */
const RENEW_BEFORE_SECONDS = 30;

/** A call needed the customer, and the visitor came back from the sign-in page without signing in. */
export class SignInNeeded extends Error {
  constructor() {
    super('Sign-in needed');
    this.name = 'SignInNeeded';
  }
}

/** The visitor went back from the sign-in service without signing in to this shop. */
export class SignInCanceled extends Error {
  constructor(readonly returnTo: string) {
    super('Sign-in canceled');
    this.name = 'SignInCanceled';
  }
}

/**
 * The customer's sign-in at the shop's own sign-in service (OpenID Connect, authorization code with PKCE).
 * The tokens live in sessionStorage, so they go with the tab.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ShopApi);
  private readonly shop = inject(ShopStore);
  private readonly i18n = inject(I18n);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly preview = inject(SHOP_PREVIEW);
  private readonly notice = inject(Notice);

  private library: Promise<typeof import('oidc-client-ts')> | null = null;
  private managing: Promise<UserManager> | null = null;
  private renewing: Promise<string | null> | null = null;

  /** The signed-in customer; null for a visitor. */
  readonly customer = signal<Customer | null>(readCustomer());

  /**
   * Finishes what an earlier page of this tab began: a sign-in that was made but not yet told to the shop.
   * Does nothing, and loads nothing, for a visitor.
   */
  async restore(): Promise<void> {
    if (this.customer() || !hasStoredSignIn()) return;
    try {
      await this.tellShop();
    } catch {
      // not signed in, then: the next step that needs the customer leads to the sign-in page
    }
  }

  /**
   * Sends the browser to the sign-in page; it comes back to `returnTo`, by default the page it left.
   * `replace` is for a page that went there by itself: Back then skips it, instead of bouncing to the sign-in again.
   * The promise ends only if the visitor comes back without having signed in.
   */
  async signIn(options: { returnTo?: string; replace?: boolean } = {}): Promise<void> {
    // nobody signs in at a preview: the page says so, and stays
    if (this.preview) {
      this.notice.note.set('preview.no_step');
      return;
    }
    const manager = await this.manager();
    const here = this.location.path(true) || '/';
    await manager.signinRedirect({
      // the sign-in's own pages are no place to come back to
      state: { returnTo: options.returnTo ?? (here.startsWith('/auth/') ? '/' : here) },
      redirectMethod: options.replace ? 'replace' : 'assign',
      ui_locales: this.i18n.language().code,
    });
  }

  /** For a sign-in that has run out: forgets it and asks for a new one, back to this page. */
  async signInAgain(): Promise<void> {
    this.setCustomer(null);
    await this.signIn({ replace: true });
  }

  /**
   * On the callback page: reads the sign-in service's answer from the address. Answers where the customer was going;
   * a SignInCanceled for a visitor who did not go on there.
   */
  async readSignIn(): Promise<string> {
    const [oidc, manager] = await Promise.all([this.oidc(), this.manager()]);
    try {
      return readReturnPath((await manager.signinRedirectCallback()).state);
    } catch (error) {
      if (error instanceof oidc.ErrorResponse && error.error === 'access_denied') throw new SignInCanceled(readReturnPath(error.state));
      throw error;
    }
  }

  /**
   * Tells the shop who signed in: once after each sign-in, before any other call of the customer's. A refusal ends the
   * sign-in; with no answer at all it is kept, so the step can be tried again.
   */
  async tellShop(): Promise<void> {
    const user = await (await this.manager()).getUser();
    if (!user?.id_token) throw new SignInNeeded();
    try {
      this.setCustomer(await this.api.tellSignIn(user.id_token));
    } catch (error) {
      if (readProblem(error).status !== 0) await this.drop();
      throw error;
    }
  }

  /** The access token for a call of the customer's, renewed when it is about to end; null for a visitor. */
  async accessToken(): Promise<string | null> {
    if (!this.customer()) return null;
    const user = await (await this.manager()).getUser();
    if (!user) {
      this.setCustomer(null);
      return null;
    }
    if (user.expires_in === undefined || user.expires_in > RENEW_BEFORE_SECONDS) return user.access_token;
    return this.renew();
  }

  /** A new access token by the refresh token. Null when the sign-in has run out and has to be made again. */
  renew(): Promise<string | null> {
    // calls that fail together share one renewal
    this.renewing ??= this.renewNow().finally(() => (this.renewing = null));
    return this.renewing;
  }

  /**
   * Signs out here, and at the sign-in service where it has an address for that: it then sends the browser to the
   * signed-out page. Ends only when the browser stays on this site.
   */
  async signOut(): Promise<void> {
    this.setCustomer(null);
    try {
      // forgets the tokens first, then leaves
      await (await this.manager()).signoutRedirect();
    } catch {
      // a sign-in service without a sign-out address, or no word from it: signed out here is enough
      forgetStoredSignIn();
    }
  }

  /** Forgets the sign-in in this tab, without a word to the sign-in service. */
  async drop(): Promise<void> {
    this.setCustomer(null);
    forgetStoredSignIn();
  }

  /**
   * Gets ready for a sign-in that is likely to come (a visitor at the checkout): the library and the sign-in
   * service's own description are fetched ahead, so the button answers at once.
   */
  warmUp(): void {
    if (this.preview) return;
    this.manager()
      .then((manager) => manager.metadataService.getMetadata())
      .catch(() => undefined);
  }

  private async renewNow(): Promise<string | null> {
    const [oidc, manager] = await Promise.all([this.oidc(), this.manager()]);
    const user = await manager.getUser();
    // without a refresh token the library would try a hidden frame, which the page's security policy forbids
    if (!user?.refresh_token) return null;
    try {
      return (await manager.signinSilent())?.access_token ?? null;
    } catch (error) {
      // the sign-in service refused: the sign-in has ended. Anything else is no answer, and the sign-in stays.
      if (error instanceof oidc.ErrorResponse) return null;
      throw error;
    }
  }

  private setCustomer(customer: Customer | null): void {
    this.customer.set(customer);
    store('session', CUSTOMER_KEY, customer ? JSON.stringify(customer) : null);
  }

  // The library is loaded when a sign-in is made or used, not for a visitor who only looks at the plans.
  private oidc(): Promise<typeof import('oidc-client-ts')> {
    return (this.library ??= import('oidc-client-ts').catch((error: unknown) => {
      // the next try loads it again, instead of failing for good on one lost answer
      this.library = null;
      throw error;
    }));
  }

  private manager(): Promise<UserManager> {
    return (this.managing ??= this.makeManager().catch((error: unknown) => {
      this.managing = null;
      throw error;
    }));
  }

  private async makeManager(): Promise<UserManager> {
    const [oidc, shop] = await Promise.all([this.oidc(), this.shop.ready()]);
    const store = new oidc.WebStorageStateStore({ store: sessionStorage });
    return new oidc.UserManager({
      authority: shop.signIn.issuer,
      client_id: shop.signIn.clientId,
      redirect_uri: new URL(SIGN_IN_CALLBACK, this.document.baseURI).href,
      post_logout_redirect_uri: new URL(SIGNED_OUT, this.document.baseURI).href,
      response_type: 'code',
      // the address alone, where the codes go: a shop needs neither the customer's name nor their picture
      scope: `openid email offline_access ${shop.signIn.scope}`.trim(),
      userStore: store,
      // the library's own default is localStorage: what a sign-in leaves behind must go with the tab too
      stateStore: store,
      // renewed here, by the refresh token, when a call needs it
      automaticSilentRenew: false,
      monitorSession: false,
    });
  }
}

/** Where a sign-in was begun, from what it took along. */
function readReturnPath(state: unknown): string {
  return safeReturnPath((state as { returnTo?: unknown } | null | undefined)?.returnTo);
}

function readCustomer(): Customer | null {
  try {
    const value: unknown = JSON.parse(readStored('session', CUSTOMER_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;
    const { customerId, email, name } = value as Record<string, unknown>;
    if (typeof customerId !== 'string' || typeof email !== 'string') return null;
    return { customerId, email, name: typeof name === 'string' ? name : null };
  } catch {
    return null;
  }
}

// The sign-in library keeps what it knows under these names. They are read and removed here by name, so that the
// library itself is not loaded, and need not answer, for it.
const LIBRARY_KEYS = 'oidc.';
const LIBRARY_SIGN_IN = 'oidc.user:';

/** Whether a sign-in is kept in this tab. */
function hasStoredSignIn(): boolean {
  try {
    return Object.keys(sessionStorage).some((key) => key.startsWith(LIBRARY_SIGN_IN));
  } catch {
    return false;
  }
}

/** Removes the tokens, and a sign-in that was begun, from this tab. */
function forgetStoredSignIn(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(LIBRARY_KEYS)) sessionStorage.removeItem(key);
  } catch {
    // no storage, so nothing was kept
  }
}
