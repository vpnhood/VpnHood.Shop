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
  "iconUrl": null,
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
  the colour.
- `currencies`: the first is the one to show a new visitor.
- `signIn`: where the shop's customers sign in: an OpenID Connect issuer (authorization code flow with PKCE, a public
  client). The scopes to ask for: `openid email profile offline_access` and `scope`. Its token address is at the
  issuer's own origin. A customer whose email address is not confirmed yet confirms it there.
- `termsOfUseUrl`, `privacyPolicyUrl` and `supportUrl` are the shop's own pages, and `appUrl` is where its customers
  get the app the code is typed into: its page in a store, or the shop's own. Each is an https address, or null.
- A product lists the terms that can be bought now, and a term the price in each of the shop's currencies that has one.
  `price` is what a new customer pays without a code; `listPrice` the price before a promotion; `promotionLabel` the
  promotion's own words, null without one; `priorPrice` is set when the price is a reduction announced to everyone: the
  lowest price of the 30 days before it, which the reduction is shown against.
- `months`: how long the code works. `renews`: charged again at its end until the customer cancels (version 1 lists only
  terms that are bought once).

`404 shop-not-found`: no such shop, or it is not open.

## A price

`POST /api/shops/{shopId}/quote` (anyone; with a customer's token the answer is that customer's own price)

```json
{ "termId": "01a2...", "currency": "USD", "promotionCode": "NEWS-7ACR" }
```

```json
{
  "currency": "USD", "listPrice": 5.00, "price": 4.00, "months": 1, "monthlyPrice": 4.00, "renews": false,
  "steps": [ { "price": 4.00, "termCount": null } ],
  "promotionId": "01a2...", "promotionLabel": "Launch: 20% off", "promotionLabelTranslations": {},
  "codeOutcome": "Applied", "priorPrice": null
}
```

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
  "promotionCode": "NEWS-7ACR",
  "returnUrl": "https://shop.example.com/orders/"
}
```

- `requestId`: a GUID the page makes for this purchase. Sent again with the same id, the same order is answered, so a
  double click or a lost answer never orders twice.
- `price`: the price the customer was shown. Another one by now is refused, and nothing is ordered.
- `returnUrl`: where the payment page sends the customer back to; the order's id is appended to it. It is a page under
  the shop's own address, which the seller sets in VpnHood! SELLER (Shop, "Shop address"), without a question mark or a
  hash. A page on your own machine (`http://localhost:...`) is taken too, for building a shop's pages.
- An order answered with no `paymentUrl` yet is still being set up by an earlier request of the same id: its own
  address (`GET orders/{orderId}`) has the payment page a moment later.

The answer is the order, waiting for its payment, with the address of the payment page:

```json
{
  "orderId": "01a2...",
  "productName": "Premium",
  "months": 1,
  "renews": false,
  "price": 4.00,
  "currency": "USD",
  "status": "AwaitingPayment",
  "createdTime": "2026-12-19T01:24:13Z",
  "expirationTime": null,
  "paymentUrl": "https://pay.example.com/..."
}
```

`status`:

| Status | Meaning |
| --- | --- |
| `AwaitingPayment` | not paid yet; `paymentUrl` leads to the payment page |
| `Processing` | paid, and the code is being made |
| `Delivered` | the code is there |
| `Canceled` | not paid in time, or the money went back before a code was made |

`expirationTime` is when the code ends; null before it is delivered, and for a code whose time starts at its first use.
`paymentUrl` is null once the order is paid or canceled.

Refusals: `409 order-price-changed`, `409 order-not-offered` (the term is not sold any more), `409 request-id-used` (the id
was used for another purchase), `503 order-not-available` (the shop can't deliver now: nothing was charged), `409
order-too-many` (more new orders in a few minutes than a person places: one that waits can still be paid), `400
order-return-url-invalid` (`returnUrl` is not under the shop's address).

`GET /api/shops/{shopId}/orders?beforeOrderId=&count=` (the customer): their orders, the newest first, 50 at a time at most.

`GET /api/shops/{shopId}/orders/{orderId}` (the customer): one order. A page that waits for a payment asks again every few
seconds until the status is `Delivered` or `Canceled`. `404 order-not-found`.

`GET /api/shops/{shopId}/orders/{orderId}/code` (the customer)

```json
{ "accessCode": "12345678901234567890", "expirationTime": null, "isEnabled": true }
```

The code is 20 digits, typed into the app as a premium code; a page shows it in groups of four. `isEnabled` is false
for a code the shop has switched off: it does not work until the shop switches it on again.
`409 order-no-code`: the order is not delivered.
