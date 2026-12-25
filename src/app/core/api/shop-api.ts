import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SHOP_CONFIG } from '../config';
import {
  Customer,
  InvoicePage,
  Order,
  OrderCode,
  OrderRequest,
  Quote,
  QuoteRequest,
  Shop,
  TicketConversation,
  TicketMessageRequest,
  TicketPage,
  TicketRequest,
} from './models';

/**
 * Whose call it is. `customer` needs the sign-in; `visitor` is open to anyone and takes the customer's token when there
 * is one; `background` is one that nobody waits for: without a sign-in that works it fails, and changes nothing of it;
 * `anyone` never takes a token.
 */
export type Caller = 'anyone' | 'visitor' | 'background' | 'customer';
export const CALLER = new HttpContextToken<Caller>(() => 'anyone');

/** A call that has no answer by then counts as the service not answering. */
const TIMEOUT_MS = 30_000;

/** The same for a call that carries files, or gets one: a phone may have a slow way to the shop. */
const FILES_TIMEOUT_MS = 180_000;

/** The customer API: every address the shop calls, and no other. */
@Injectable({ providedIn: 'root' })
export class ShopApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SHOP_CONFIG);

  shop(): Promise<Shop> {
    return this.get<Shop>('', 'anyone');
  }

  quote(request: QuoteRequest): Promise<Quote> {
    return this.post<Quote>('/quote', request, 'visitor');
  }

  /** Tells the shop who signed in: once after each sign-in, before any call of the customer's. */
  tellSignIn(idToken: string): Promise<Customer> {
    return this.post<Customer>('/customer/sign-in', { idToken }, 'anyone');
  }

  order(request: OrderRequest): Promise<Order> {
    return this.post<Order>('/orders', request, 'customer');
  }

  /** The customer's orders, the newest first; `beforeOrderId` asks for the ones older than it. */
  orders(count: number, beforeOrderId?: string): Promise<Order[]> {
    const params: Record<string, string> = { count: String(count) };
    if (beforeOrderId) params['beforeOrderId'] = beforeOrderId;
    return this.get<Order[]>('/orders', 'customer', params);
  }

  /** The customer's invoices and credit notes, the newest first; `pageToken` is an earlier answer's, for the ones older than its. */
  invoices(count: number, pageToken?: string): Promise<InvoicePage> {
    const params: Record<string, string> = { count: String(count) };
    if (pageToken) params['pageToken'] = pageToken;
    return this.get<InvoicePage>('/invoices', 'customer', params);
  }

  orderById(orderId: string): Promise<Order> {
    return this.get<Order>(`/orders/${encodeURIComponent(orderId)}`, 'customer');
  }

  code(orderId: string): Promise<OrderCode> {
    return this.get<OrderCode>(`/orders/${encodeURIComponent(orderId)}/code`, 'customer');
  }

  /** Stops a code's renewal, or turns it on again. Takes the code's order or one of its renewals, and answers with it. */
  setRenewal(orderId: string, step: 'cancel' | 'resume'): Promise<Order> {
    return this.post<Order>(`/orders/${encodeURIComponent(orderId)}/subscription/${step}`, {}, 'customer');
  }

  /** The payment service's page of the customer's own payment methods, which comes back to `returnUrl`. */
  paymentMethods(returnUrl: string): Promise<{ readonly url: string }> {
    return this.post<{ readonly url: string }>('/customer/payment-methods', { returnUrl }, 'customer');
  }

  /** The customer's tickets, the last written on first; `pageToken` is an earlier answer's, for the ones older than its. */
  tickets(count: number, pageToken?: string): Promise<TicketPage> {
    const params: Record<string, string> = { count: String(count) };
    if (pageToken) params['pageToken'] = pageToken;
    return this.get<TicketPage>('/tickets', 'customer', params);
  }

  /** How many of the customer's tickets have an answer they have not read. */
  async newAnswers(): Promise<number> {
    return (await this.get<{ readonly newAnswers: number }>('/tickets/summary', 'background')).newAnswers;
  }

  ticket(ticketNumber: string): Promise<TicketConversation> {
    return this.get<TicketConversation>(ticketPath(ticketNumber), 'customer');
  }

  openTicket(request: TicketRequest, language: string): Promise<TicketConversation> {
    return this.post<TicketConversation>('/tickets', request, 'customer', FILES_TIMEOUT_MS, language);
  }

  writeOnTicket(ticketNumber: string, request: TicketMessageRequest, language: string): Promise<TicketConversation> {
    return this.post<TicketConversation>(`${ticketPath(ticketNumber)}/messages`, request, 'customer', FILES_TIMEOUT_MS, language);
  }

  /** Closes a ticket, up to the last message that the page showed: over an answer that came since it is refused. */
  closeTicket(ticketNumber: string, seenMessageTime: string): Promise<TicketConversation> {
    return this.post<TicketConversation>(`${ticketPath(ticketNumber)}/close`, { seenMessageTime }, 'customer');
  }

  /** The customer has read a ticket, up to the last message that the page showed. */
  async readTicket(ticketNumber: string, seenMessageTime: string): Promise<void> {
    await this.post<null>(`${ticketPath(ticketNumber)}/read`, { seenMessageTime }, 'customer');
  }

  ticketFile(ticketNumber: string, fileId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(this.address(`${ticketPath(ticketNumber)}/files/${encodeURIComponent(fileId)}`), {
        responseType: 'blob',
        context: new HttpContext().set(CALLER, 'customer'),
        timeout: FILES_TIMEOUT_MS,
      }),
    );
  }

  private get<T>(path: string, caller: Caller, params?: Record<string, string>): Promise<T> {
    return firstValueFrom(
      this.http.get<T>(this.address(path), { params, context: new HttpContext().set(CALLER, caller), timeout: TIMEOUT_MS }),
    );
  }

  /** `language`: the page's, where the shop answers later by a mail that speaks it. */
  private post<T>(path: string, body: object, caller: Caller, timeout: number = TIMEOUT_MS, language?: string): Promise<T> {
    const headers = language ? { 'Accept-Language': language } : undefined;
    return firstValueFrom(
      this.http.post<T>(this.address(path), body, { headers, context: new HttpContext().set(CALLER, caller), timeout }),
    );
  }

  private address(path: string): string {
    if (!this.config) throw new Error('The shop has no configuration');
    return `${this.config.apiUrl}/api/shops/${encodeURIComponent(this.config.shopId)}${path}`;
  }
}

const ticketPath = (ticketNumber: string): string => `/tickets/${encodeURIComponent(ticketNumber)}`;
