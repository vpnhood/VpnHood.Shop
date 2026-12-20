import { Routes } from '@angular/router';
import { SIGNED_OUT, SIGN_IN_CALLBACK } from './core/auth/auth';
import { pageTitle } from './core/title';
import { NotFoundPage } from './pages/not-found/not-found-page';
import { PlansPage } from './pages/plans/plans-page';

/**
 * The shop's pages. The plans come with the first load; the pages behind a choice or a sign-in are loaded when they
 * are needed, and fetched ahead while the visitor reads the plans.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', component: PlansPage },
  {
    path: 'checkout/:termId',
    title: pageTitle('title.checkout'),
    loadComponent: () => import('./pages/checkout/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'orders',
    title: pageTitle('title.orders'),
    loadComponent: () => import('./pages/orders/orders-page').then((m) => m.OrdersPage),
  },
  {
    // where the payment page sends the customer back to: the order's id is appended to ".../orders/"
    path: 'orders/:orderId',
    title: pageTitle('title.order'),
    loadComponent: () => import('./pages/order/order-page').then((m) => m.OrderPage),
  },
  {
    path: 'invoices',
    title: pageTitle('title.invoices'),
    loadComponent: () => import('./pages/invoices/invoices-page').then((m) => m.InvoicesPage),
  },
  {
    // an invoice is its order's: the address names the order
    path: 'invoices/:orderId',
    title: pageTitle('title.invoice'),
    loadComponent: () => import('./pages/invoice/invoice-page').then((m) => m.InvoicePage),
  },
  {
    path: SIGN_IN_CALLBACK,
    title: pageTitle('title.signing_in'),
    loadComponent: () => import('./pages/auth/sign-in-callback-page').then((m) => m.SignInCallbackPage),
  },
  {
    path: SIGNED_OUT,
    title: pageTitle('title.signed_out'),
    loadComponent: () => import('./pages/auth/signed-out-page').then((m) => m.SignedOutPage),
  },
  { path: '**', title: pageTitle('title.not_found'), component: NotFoundPage },
];
