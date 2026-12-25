// The customer API's answers and requests, as docs/customer-api.md gives them.

/** A text in other languages, by language code: `{ "fa": "ویژه" }`. */
export type Translations = Readonly<Record<string, string>>;

export interface Shop {
  readonly shopId: string;
  readonly name: string;
  readonly color: string | null;
  /** The shop's own icon, a square picture at the API's origin. */
  readonly iconUrl: string | null;
  /** Another one for dark pages; null where the first is for both. */
  readonly darkIconUrl: string | null;
  /** The first is the one to show a new visitor. */
  readonly currencies: readonly string[];
  readonly signIn: SignIn;
  readonly termsOfUseUrl: string | null;
  readonly privacyPolicyUrl: string | null;
  readonly supportUrl: string | null;
  /** The customers can write to the shop on these pages, and are answered there. */
  readonly hasTickets?: boolean;
  /** They hear of the answer by email too. */
  readonly hasTicketMails?: boolean;
  /** Where the customers get the app the code is typed into: its page in a store, or the shop's own. */
  readonly appUrl: string | null;
  /** The shop's own app, which has a page here to get it from; null for a shop without one. */
  readonly app?: ShopApp | null;
  readonly products: readonly Product[];
}

export interface ShopApp {
  readonly name: string;
  readonly downloads: readonly AppDownload[];
}

/** The kinds of download this page shows. */
export type DownloadKind =
  | 'GooglePlay'
  | 'GalaxyStore'
  | 'AndroidFile'
  | 'AppStore'
  | 'AppleTv'
  | 'MicrosoftStore'
  | 'WindowsFile'
  | 'LinuxFile'
  | 'RouterArm64File'
  | 'RouterX64File';

/** One way to get the app: its page in a store, or a file. */
export interface AppDownload {
  /** A service that is newer than this page may name others than these. */
  readonly kind: DownloadKind | (string & {});
  readonly url: string;
  /** Null for a store, which has its own. */
  readonly version: string | null;
  /** In bytes; null for a store. */
  readonly size: number | null;
  /** The oldest version of the device's system that it runs on; null where nothing is known of it. */
  readonly minOsVersion: string | null;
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
  /** A code of it may renew by itself: whoever pays chooses that on the payment page. */
  readonly canAutoRenew: boolean;
  readonly terms: readonly Term[];
}

export interface Term {
  readonly termId: string;
  /** How long the code works. */
  readonly months: number;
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
  /** What that makes a month, over the months that the price is for. */
  readonly monthlyPrice: number;
  /** Every payment of a code that renews by itself, in order: what each costs once an offer is over. */
  readonly steps: readonly PriceStep[];
  /** The promotion's own words; null without one. */
  readonly promotionLabel: string | null;
  readonly promotionLabelTranslations: Translations | null;
  /** Set for a reduction announced to everyone: the lowest price of the 30 days before it. */
  readonly priorPrice: number | null;
}

export interface PriceStep {
  readonly price: number;
  /** How many payments are at this price; null for every one from then on. */
  readonly termCount: number | null;
}

/** A term's price in one currency, as the shop lists it. */
export interface TermPrice extends PriceFacts {
  /**
   * How long the code works for the price: the term's months, and those a promotion adds. The price a month is over
   * them. An API that does not say them yet leaves a page nothing to lead with a price a month by.
   */
  readonly months?: number;
}

export interface QuoteRequest {
  readonly termId: string;
  readonly currency: string;
  readonly promotionCode?: string;
  /** The customer's order whose code is to run on; left out for a new code. */
  readonly renewedOrderId?: string;
}

/** What became of a promotion code. */
export type CodeOutcome =
  'Applied' | 'Unknown' | 'NotStarted' | 'Ended' | 'UsedUp' | 'NotForThisPurchase' | 'NotForThisBuyer' | 'NotBetter';

export interface Quote extends PriceFacts {
  readonly months: number;
  readonly canAutoRenew: boolean;
  readonly promotionId: string | null;
  /** Null when no code was sent. */
  readonly codeOutcome: CodeOutcome | null;
  /** What an applied code changed: how much less is paid, and how many months more the code works, than without it. */
  readonly codeSaving?: number | null;
  readonly codeMonths?: number | null;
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
  /** How long the code works for that price, as the customer was shown it. */
  readonly months?: number;
  /** Where the code can renew by itself: every payment as the customer was shown them, for the case that they choose so. */
  readonly steps?: readonly PriceStep[];
  readonly promotionCode?: string;
  /** The order whose code is to run on with this purchase; left out, a new code is bought. */
  readonly renewedOrderId?: string;
  /** Where the payment page sends the customer back to; the order's id is appended to it. */
  readonly returnUrl: string;
}

export type OrderStatus = 'AwaitingPayment' | 'Processing' | 'Delivered' | 'Canceled';

export interface Order {
  readonly orderId: string;
  /** Only a term of the same product renews the order's code. */
  readonly productId: string;
  readonly termId: string;
  readonly productName: string;
  readonly months: number;
  /** Whether whoever paid it chose to be charged for each next term; null before it is paid. */
  readonly renews: boolean | null;
  readonly price: number;
  readonly currency: string;
  readonly status: OrderStatus;
  readonly createdTime: string;
  /** When the order was paid; null before. */
  readonly paidTime: string | null;
  /** Its invoice, from when it was paid; null before, and for an order that cost nothing. */
  readonly invoice: OrderInvoice | null;
  /** When the code ends; null before it is delivered, and for a code whose time starts at its first use. */
  readonly expirationTime: string | null;
  /** The payment page; null once the order is paid or canceled. */
  readonly paymentUrl: string | null;
  /** The order that the code came with, for an order that renews it; null for an order of a new code. */
  readonly renewedOrderId: string | null;
  /** An order by hand that renews this order's code, and still waits for its payment or for the code to run on. */
  readonly openRenewalId: string | null;
  /** The term that was last paid for this order's code, which more time by hand begins with; null before it is paid. */
  readonly lastTermId: string | null;
  /** How the code renews by itself; null for one that doesn't. */
  readonly subscription: Subscription | null;
  /**
   * The app store that charges for it, for what its customer bought in the shop's own app: 'GooglePlay', 'AppStore'. Null for an order of the
   * shop's own, and left out by an API from before there were any.
   */
  readonly store?: string | null;
}

/** An order's invoice, which the payment service made as the order was paid. */
export interface OrderInvoice {
  /** As it is printed: "37" in the shop's own series, or "K7Q4MX-0003" in its customer's. */
  readonly number: string;
  /** Its page there, to read, print or save: whoever has the address can read it. */
  readonly url: string;
}

/** An invoice of the customer's, or a credit note for money that went back; a receipt is of credit, which no shop sells its customers. */
export interface Invoice extends OrderInvoice {
  readonly kind: 'Invoice' | 'CreditNote' | 'Receipt';
  readonly issuedTime: string;
  /** Below zero on a credit note. */
  readonly amount: number;
  readonly currency: string;
}

export interface InvoicePage {
  readonly invoices: readonly Invoice[];
  /** What the older ones are asked for by; null at the end. */
  readonly nextPageToken: string | null;
}

export type SubscriptionStatus = 'Active' | 'Canceled' | 'Ended';

export interface Subscription {
  readonly status: SubscriptionStatus;
  readonly months: number;
  readonly paidUntilTime: string;
  /** The next payment waits for the customer's bank. */
  readonly isCharging: boolean;
  /** Null while that is under way, and where nothing is charged any more. */
  readonly nextChargeTime: string | null;
  /** The price the customer agreed to. */
  readonly nextPrice: number;
  readonly currency: string;
  /** The payment method was refused, or none is kept any more: it is tried again at `nextChargeTime`. */
  readonly hasPaymentProblem: boolean;
}

export interface OrderCode {
  /** 20 digits. */
  readonly accessCode: string;
  readonly expirationTime: string | null;
  readonly isEnabled: boolean;
}

/** Where a ticket stands. `New`, `NewMessage` and `InProgress` wait for the shop. */
export type TicketState = 'New' | 'NewMessage' | 'InProgress' | 'Answered' | 'Closed';

/** A question to the shop: a conversation, with a number that both sides call it by. */
export interface Ticket {
  readonly ticketNumber: string;
  readonly subject: string;
  /** A service that is newer than this page may name others than these. */
  readonly state: TicketState | (string & {});
  readonly createdTime: string;
  readonly lastMessageTime: string;
  /** There is an answer that the customer has not read. */
  readonly hasNewAnswer: boolean;
  /** The order it is about; null where the customer named none. */
  readonly aboutId: string | null;
}

export interface TicketPage {
  readonly tickets: readonly Ticket[];
  /** What the older ones are asked for by; null at the end. */
  readonly nextPageToken: string | null;
}

export interface TicketConversation {
  readonly ticket: Ticket;
  /** In the order they were written. */
  readonly messages: readonly TicketMessage[];
}

export interface TicketMessage {
  readonly messageId: string;
  /** An answer of the shop's; else the customer's own. */
  readonly isFromStaff: boolean;
  /** The shop's name on an answer. */
  readonly authorName: string;
  readonly text: string;
  readonly files: readonly TicketFile[];
  readonly createdTime: string;
}

export interface TicketFile {
  readonly fileId: string;
  readonly fileName: string;
  /** What the file itself is, whatever its name. */
  readonly contentType: string;
  /** In bytes. */
  readonly size: number;
  /** It is gone, a while after its ticket was closed: its name alone is left. */
  readonly isDeleted: boolean;
}

/** A file on its way to the shop. */
export interface TicketUpload {
  readonly fileName: string;
  /** Its bytes, in base64. */
  readonly content: string;
}

export interface TicketMessageRequest {
  /** A GUID the page makes for this message: sent again, it is kept once. */
  readonly requestId: string;
  readonly text: string;
  readonly files: readonly TicketUpload[];
}

/** A new ticket, with its first message. */
export interface TicketRequest extends TicketMessageRequest {
  /** The customer's order it is about. */
  readonly aboutId?: string;
}
