import { Injectable, signal } from '@angular/core';

/**
 * What a visitor chose on the plans, kept while they look around the shop: back from a product's page or a checkout,
 * they find the plans as they left them.
 */
@Injectable({ providedIn: 'root' })
export class PlansChoice {
  /** The length that the switch of lengths shows, in months; null before a visitor chose one. */
  readonly period = signal<number | null>(null);
}
