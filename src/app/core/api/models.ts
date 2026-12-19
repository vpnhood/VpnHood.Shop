// The customer API's answers and requests, as docs/customer-api.md gives them.

/** A text in other languages, by language code: `{ "fa": "ویژه" }`. */
export type Translations = Readonly<Record<string, string>>;

export interface Shop {
  readonly shopId: string;
  readonly name: string;
  readonly color: string | null;
  readonly iconUrl: string | null;
  /** The first is the one to show a new visitor. */
  readonly currencies: readonly string[];
  readonly signIn: SignIn;
  readonly termsOfUseUrl: string | null;
  readonly privacyPolicyUrl: string | null;
  readonly supportUrl: string | null;
  /** Where the customers get the app the code is typed into: its page in a store, or the shop's own. */
  readonly appUrl: string | null;
  readonly products: readonly Product[];
}

/** Where the shop's customers sign in: an OpenID Connect issuer and its public client. */
export interface SignIn {
  readonly issuer: string;
  readonly clientId: string;
  readonly scope: string;
}

export interface Product {
  readonly productId: string;
  readonly name: string;
  readonly nameTranslations: Translations | null;
  readonly description: string | null;
  readonly descriptionTranslations: Translations | null;
  readonly terms: readonly Term[];
}

export interface Term {
  readonly termId: string;
  /** How long the code works. */
  readonly months: number;
  /** Charged again at its end until the customer cancels. */
  readonly renews: boolean;
  readonly isFeatured: boolean;
  /** One for each of the shop's currencies that the term has a price in. */
  readonly prices: readonly TermPrice[];
}

/** What a price is and what it is shown against. */
export interface PriceFacts {
  readonly currency: string;
  /** The price before a promotion. */
  readonly listPrice: number;
  /** What the customer pays. */
  readonly price: number;
  readonly monthlyPrice: number;
  /** The promotion's own words; null without one. */
  readonly promotionLabel: string | null;
  readonly promotionLabelTranslations: Translations | null;
  /** Set for a reduction announced to everyone: the lowest price of the 30 days before it. */
  readonly priorPrice: number | null;
}

export type TermPrice = PriceFacts;

export interface QuoteRequest {
  readonly termId: string;
  readonly currency: string;
  readonly promotionCode?: string;
}

/** What became of a promotion code. */
export type CodeOutcome =
  'Applied' | 'Unknown' | 'NotStarted' | 'Ended' | 'UsedUp' | 'NotForThisPurchase' | 'NotForThisBuyer' | 'NotBetter';

export interface Quote extends PriceFacts {
  readonly months: number;
  readonly renews: boolean;
  readonly steps: readonly { readonly price: number; readonly termCount: number | null }[];
  readonly promotionId: string | null;
  /** Null when no code was sent. */
  readonly codeOutcome: CodeOutcome | null;
}

export interface Customer {
  readonly customerId: string;
  readonly email: string;
  readonly name: string | null;
}

export interface OrderRequest {
  /** A GUID the page makes for this purchase: sent again, the same order is answered. */
  readonly requestId: string;
  readonly termId: string;
  readonly currency: string;
  /** The price the customer was shown. */
  readonly price: number;
  readonly promotionCode?: string;
  /** Where the payment page sends the customer back to; the order's id is appended to it. */
  readonly returnUrl: string;
}

export type OrderStatus = 'AwaitingPayment' | 'Processing' | 'Delivered' | 'Canceled';

export interface Order {
  readonly orderId: string;
  readonly productName: string;
  readonly months: number;
  readonly renews: boolean;
  readonly price: number;
  readonly currency: string;
  readonly status: OrderStatus;
  readonly createdTime: string;
  /** When the code ends; null before it is delivered, and for a code whose time starts at its first use. */
  readonly expirationTime: string | null;
  /** The payment page; null once the order is paid or canceled. */
  readonly paymentUrl: string | null;
}

export interface OrderCode {
  /** 20 digits. */
  readonly accessCode: string;
  readonly expirationTime: string | null;
  readonly isEnabled: boolean;
}
