# The customer API, version 1

What a shop's own pages call: the storefront, the checkout and the customer's account. VpnHood! SHOP uses nothing else, so
whatever SHOP does, a shop's own pages can do too.

- Every address is under `{apiUrl}/api/shops/{shopId}`. `shopId` is the shop's id, a GUID.
- JSON in and out, names in camelCase, enums as their names, times in UTC as ISO 8601, money as a decimal number with its
  currency beside it (ISO 4217, upper case).
- An address that needs the customer takes `Authorization: Bearer <access token>`, the access token of the shop's own sign-in
  (below). Without one, or with one that has run out, the answer is 401.
- A refusal is `application/problem+json`: `{ "status": 409, "code": "order-price-changed", "detail": "..." }`. `code` names
  the reason and stays as it is; `detail` is English, for a developer. A page shows its own words for a code.
- Every origin may call these addresses from a browser (CORS): they take no cookie.

## The shop

`GET /api/shops/{shopId}` (anyone)

```json
{
  "shopId": "0190f5a2-7c1e-7a3b-9d4e-2f6b8c1a5e70",
  "name": "Falcon VPN",
  "color": "#594ae2",
  "iconUrl": "https://seller.example.com/api/shops/0190f5a2-.../icons/8c1f0b...",
  "darkIconUrl": null,
  "currencies": ["USD", "EUR"],
  "signIn": { "issuer": "https://id.example.com/", "clientId": "shop", "scope": "shop" },
  "termsOfUseUrl": null,
  "privacyPolicyUrl": null,
  "supportUrl": null,
  "appUrl": null,
  "products": [
    {
      "productId": "01a2...",
      "name": "Premium",
      "nameTranslations": { "fa": "ویژه" },
      "description": "Every server, on up to 5 devices.",
      "descriptionTranslations": {},
      "terms": [
        {
          "termId": "01a2...",
          "months": 1,
          "renews": false,
          "isFeatured": false,
          "prices": [
            {
              "currency": "USD",
              "listPrice": 5.00,
              "price": 4.00,
              "monthlyPrice": 4.00,
              "steps": [ { "price": 4.00, "termCount": 1 } ],
              "promotionLabel": "Launch: 20% off",
              "promotionLabelTranslations": {},
              "priorPrice": 5.00
            }
          ]
        }
      ]
    }
  ]
}
```

- `color` and `iconUrl` are the shop's brand; either may be null. Without an icon a page shows the first letter of `name` on
  the colour. `iconUrl` is a square PNG of 512 pixels at the API's own origin, and `darkIconUrl` another one for dark pages,
  null where the first is for both. With `?size=128` after it, either is a small copy. Another icon has another address, so a
  browser keeps one for good.
- `currencies`: the first is the one to show a new visitor.
- `signIn`: where the shop's customers sign in: an OpenID Connect issuer (authorization code flow with PKCE, a public
  client). The scopes to ask for: `openid email offline_access` and `scope`. A shop needs the email address alone, and
  a sign-in that many shops share gives it nothing more. Its token address is at the issuer's own origin. A customer
  whose email address is not confirmed yet confirms it there, and one who doesn't go on to the shop comes back with
  `error=access_denied`.
- `termsOfUseUrl`, `privacyPolicyUrl` and `supportUrl` are the shop's own pages, and `appUrl` is where its customers
  get the app the code is typed into: its page in a store, or the shop's own. Each is an https address, or null.
- A product lists the terms that can be bought now, and a term the price in each of the shop's currencies that has one.
  `price` is what a new customer pays without a code; `listPrice` the price before a promotion; `promotionLabel` the
  promotion's own words, null without one; `priorPrice` is set when the price is a reduction announced to everyone: the
  lowest price of the 30 days before it, which the reduction is shown against.
- `months`: how long the code works. `renews`: charged again at its end until the customer cancels; a term without it is
  bought once. A product may have the same length in both kinds, each with its own price.
- `steps`: what each payment is, as in "A price" below. A page shows what a renewal costs once an offer is over.

`404 shop-not-found`: no such shop, or it is not open.

## A price

`POST /api/shops/{shopId}/quote` (anyone; with a customer's token the answer is that customer's own price)

```json
{ "termId": "01a2...", "currency": "USD", "promotionCode": "NEWS-7ACR" }
```

```json
{
  "currency": "USD", "listPrice": 5.00, "price": 4.00, "months": 1, "monthlyPrice": 4.00, "renews": true,
  "steps": [ { "price": 4.00, "termCount": 1 }, { "price": 5.00, "termCount": null } ],
  "promotionId": "01a2...", "promotionLabel": "Launch: 20% off", "promotionLabelTranslations": {},
  "codeOutcome": "Applied", "priorPrice": null
}
```

`months` is how long the first payment's term is: the term's own months, and those an offer adds to it.

`codeOutcome` is null when no code was sent, else one of `Applied`, `Unknown`, `NotStarted`, `Ended`, `UsedUp`,
`NotForThisPurchase`, `NotForThisBuyer`, `NotBetter`. A code that is not applied changes nothing else in the answer. A
promotion code is taken in capital or small letters alike.

`steps` are the prices term after term, for a term that renews: `termCount` terms at `price`, and null for every term
from then on. A term that is bought once has one step.

Refusals: `404 term-not-found`, `400 currency-not-chosen`, `404 price-not-found`.

## The customer

`POST /api/shops/{shopId}/customer/sign-in` (anyone) `{ "idToken": "<the ID token of the sign-in>" }`

Tells the shop who signed in, once after each sign-in and before any other call: it makes the customer on their first visit.

```json
{ "customerId": "01a2...", "email": "sara@example.com", "name": "Sara" }
```

`GET /api/shops/{shopId}/customer` (the customer): the same answer. `404 customer-not-found` before the sign-in was told.

Refusals of the sign-in: `400 sign-in-invalid` (the token is not the shop's, or has run out), `403 email-not-verified`.

## Orders

`POST /api/shops/{shopId}/orders` (the customer)

```json
{
  "requestId": "6f2c7e0e-...",
  "termId": "01a2...",
  "currency": "USD",
  "price": 4.00,
  "months": 1,
  "steps": [ { "price": 4.00, "termCount": 1 }, { "price": 5.00, "termCount": null } ],
  "promotionCode": "NEWS-7ACR",
  "renewedOrderId": null,
  "returnUrl": "https://shop.example.com/orders/"
}
```

- `requestId`: a GUID the page makes for this purchase. Sent again with the same id, the same order is answered, so a
  double click or a lost answer never orders twice.
- `price`: the price the customer was shown. Another one by now is refused, and nothing is ordered.
- `months`: how long the code works for that price, as the quote gave it, with the months an offer adds. Another length by
  now is refused as another price is. It may be left out.
- `steps`: for a term that renews, every payment the customer was shown, as the quote (or the window) gave them. Others by
  now are refused as another price is: nobody is charged later what they did not agree to. Left out for a term that is
  bought once.
- A term that renews is an agreement to be charged again: the page says so beside the button that pays, with each price
  and how to cancel. The payment page keeps the method the customer pays with, and asks them nothing more.
- `renewedOrderId`: the customer's order whose code is to run on with this purchase, for "Renew"; left out, a new code is
  bought. Its term is one of the same product, in either kind: one that renews begins to renew the code by itself, and
  one that is bought once ends a renewal that went on before. A code has one open renewal at a time: a new one closes the
  payment page of an earlier one that was left unpaid.
- `returnUrl`: where the payment page sends the customer back to; the order's id is appended to it. It is a page under
  the shop's own address, which the seller sets in VpnHood! SELLER (Shop, "Shop address"), without a question mark or a
  hash. A page on your own machine (`http://localhost:...`) is taken too, for building a shop's pages.
- An order answered with no `paymentUrl` yet is still being set up by an earlier request of the same id: its own
  address (`GET orders/{orderId}`) has the payment page a moment later.

The answer is the order, waiting for its payment, with the address of the payment page:

```json
{
  "orderId": "01a2...",
  "productId": "01a2...",
  "termId": "01a2...",
  "productName": "Premium",
  "months": 1,
  "renews": true,
  "price": 4.00,
  "currency": "USD",
  "status": "AwaitingPayment",
  "createdTime": "2026-12-19T01:24:13Z",
  "paidTime": null,
  "invoice": null,
  "expirationTime": null,
  "paymentUrl": "https://pay.example.com/...",
  "renewedOrderId": null,
  "openRenewalId": null,
  "subscription": null
}
```

`status`:

| Status | Meaning |
| --- | --- |
| `AwaitingPayment` | not paid yet; `paymentUrl` leads to the payment page |
| `Processing` | paid, and the code is being made |
| `Delivered` | the code is there |
| `Canceled` | not paid in time, or the money went back before a code was made |

- `paidTime` is when the order was paid; null before.
- `invoice` is the order's invoice, from when it was paid: null before, and for an order that cost nothing (Invoices,
  below).
- `expirationTime` is when the code ends; null before it is delivered, and for a code whose time starts at its first use.
- `paymentUrl` is null once the order is paid or canceled.
- `renewedOrderId` is set for an order that renews a code: the order that the code came with. `openRenewalId` is such an
  order by hand that still waits for its payment or for the code to run on, told with the code it renews.
- `subscription` says how the code is renewed by itself (below), and is null for a code that isn't.

Refusals: `409 order-price-changed`, `409 order-not-offered` (the term is not sold any more, or, for a renewal, is one of
another product), `409 request-id-used` (the id was used for another purchase), `503 order-not-available` (the shop can't
deliver now: nothing was charged), `503 order-renewals-unavailable` (the shop can keep no payment method now, so nothing
that renews is sold: offer a term that is bought once), `409 order-too-many` (more new orders in a few minutes than a person
places: one that waits can still be paid), `409 customer-payment-off` (the shop takes no online payment from this customer:
its support says how they can pay), `400 order-return-url-invalid` (`returnUrl` is not under the shop's address).

Refusals of a renewal, nothing charged: `409 order-code-not-started` (the code has no end yet: its time starts at its first
use), `409 order-paid-ahead` (more than the term's length is left already), `409 order-renews-already` (it renews by
itself), `409 order-code-off` (the shop switched the code off), `409 sale-still-running` (a paid renewal of it is still on
its way), `404 order-not-found`.

`GET /api/shops/{shopId}/orders?beforeOrderId=&count=` (the customer): their codes, the newest first, 50 at a time at most.
A renewal is no order of its own here: the code it renews has the new `expirationTime`.

`GET /api/shops/{shopId}/orders/{orderId}` (the customer): one order. A page that waits for a payment asks again every few
seconds until the status is `Delivered` or `Canceled`. `404 order-not-found`.

`GET /api/shops/{shopId}/orders/{orderId}/code` (the customer)

```json
{ "accessCode": "12345678901234567890", "expirationTime": null, "isEnabled": true }
```

The code is 20 digits, typed into the app as a premium code; a page shows it in groups of four. `isEnabled` is false
for a code the shop has switched off: it does not work until the shop switches it on again. A renewal's code is the one it
renewed. `409 order-no-code`: the order is not delivered.

## Invoices

Every order that is paid has its invoice, an order that gave a code more time too; an order that cost nothing has none. The
payment service makes it as the order is paid, and a credit note where money of it goes back, and shows each on a page of its
own, to read, print or save. An order names its invoice:

```json
{
  "number": "K7Q4MX-0003",
  "url": "https://pay.example.com/api/invoices/..."
}
```

- `number` is the invoice's number as it is printed: text, never a number to count with. Its seller chooses one series for the
  shop (`1`, `2`, `3`) or one for each customer, after a prefix made by chance (`K7Q4MX-0001`).
- `url` is its page: whoever has the address can read it, and it never ends. Add `lang`, a language tag as `de` or `pt-BR`, for a page
  in your shop's language, and `theme`, `light` or `dark`, for its look.

`GET /api/shops/{shopId}/invoices?pageToken=&count=` (the customer): what they were given in writing for their money, the newest
first, 50 at a time at most.

```json
{
  "invoices": [
    {
      "kind": "Invoice",
      "number": "K7Q4MX-0003",
      "issuedTime": "2026-12-20T09:15:02Z",
      "amount": 29.99,
      "currency": "USD",
      "periodStartTime": null,
      "url": "https://pay.example.com/api/invoices/..."
    }
  ],
  "nextPageToken": null
}
```

- `kind`: `Invoice`; `CreditNote` for money that went back, whose `amount` is below zero.
- `nextPageToken` asks for the older ones, as `pageToken`; null at the end.
- `503 shop-payment-unreachable`: the payment service doesn't answer now. An order still names its invoice.

## A code that renews by itself

An order of a term that renews has its `subscription` once its code is delivered:

```json
{
  "status": "Active",
  "months": 1,
  "paidUntilTime": "2027-01-19T01:24:15Z",
  "isCharging": false,
  "nextChargeTime": "2027-01-18T01:24:15Z",
  "nextPrice": 5.00,
  "currency": "USD",
  "hasPaymentProblem": false
}
```

| Status | Meaning |
| --- | --- |
| `Active` | the next term is charged at `nextChargeTime`, a day before the code ends, and the same code runs on |
| `Canceled` | nothing more is charged, and the code works until `paidUntilTime` |
| `Ended` | over: the code ended after a cancel, or the payment method was refused too often |

- `nextPrice` is the price the customer agreed to, whatever the shop asks by then.
- `isCharging`: the next payment waits for the customer's bank, which may take days; `nextChargeTime` is null meanwhile.
- The payment method is the one the customer keeps with the shop: the one they agreed with, until they choose another on
  the payment service's page (below).
- `hasPaymentProblem`: the payment method was refused, or the customer keeps none any more. It is tried again at
  `nextChargeTime`, four times in all. The customer can change their method, or pay by hand: an order with
  `renewedOrderId`, which begins the renewal anew.

`POST /api/shops/{shopId}/orders/{orderId}/subscription/cancel` (the customer): nothing more is charged. A payment that is
under way is the last.

`POST /api/shops/{shopId}/orders/{orderId}/subscription/resume` (the customer): renews again after a cancel, while the code
still works. After a payment problem it has the next payment tried at once.

Both answer with the order, and take the id of the code's order or of one of its renewals. Refusals: `404
subscription-not-found` (the code does not renew, or no longer), `409 subscription-ended`.

`POST /api/shops/{shopId}/customer/payment-methods` (the customer) `{ "returnUrl": "https://shop.example.com/orders/" }`

```json
{ "url": "https://pay.example.com/..." }
```

The payment service's own page, where the customer sees the payment methods that are kept for them, adds one and removes one.
It is for them alone and works for a short while, so it is asked for when the customer goes there. `returnUrl` is as an
order's. Refusals: `409 sale-no-payment-method` (they have paid nothing here yet), `400 order-return-url-invalid`.
