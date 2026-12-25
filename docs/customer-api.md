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
  "hasTickets": true,
  "hasTicketMails": true,
  "appUrl": null,
  "app": {
    "name": "Falcon VPN",
    "downloads": [
      {
        "kind": "GooglePlay",
        "url": "https://play.google.com/store/apps/details?id=com.example.falconvpn",
        "version": null,
        "size": null,
        "minOsVersion": "7.0"
      },
      {
        "kind": "WindowsFile",
        "url": "https://files.example.com/6f1c0d5e/1.0.3/FalconVPN-win-x64.exe",
        "version": "1.0.3",
        "size": 71303168,
        "minOsVersion": "10"
      }
    ]
  },
  "products": [
    {
      "productId": "01a2...",
      "name": "Premium",
      "nameTranslations": { "fa": "ویژه" },
      "description": "Every server, on up to 5 devices.",
      "descriptionTranslations": {},
      "canAutoRenew": true,
      "terms": [
        {
          "termId": "01a2...",
          "months": 1,
          "isFeatured": false,
          "prices": [
            {
              "currency": "USD",
              "listPrice": 5.00,
              "price": 4.00,
              "months": 1,
              "monthlyPrice": 4.00,
              "steps": [ { "price": 4.00, "termCount": 1 }, { "price": 5.00, "termCount": null } ],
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
- `hasTickets`: the shop's customers can write to it on these pages, and are answered there (Support, below). False: its
  support is at `supportUrl`, or it names none.
- `hasTicketMails`: they hear of the answer by email too, with its words. For a page to say where the answer comes.
- `app` is the shop's own app and every way to get it now, for a page of its own: null for a shop without one, whose
  `appUrl` may still say where an app is. A download is a store's page (`GooglePlay`, `GalaxyStore`, `AppStore`, `AppleTv`,
  `MicrosoftStore`) or a file: `AndroidFile` (an APK), `WindowsFile` (a setup), `LinuxFile` (an installer, run as root by
  `sudo bash`), and `RouterArm64File` and `RouterX64File` (packages for OpenWrt routers). `version` and `size`, in bytes, are a
  file's, and null where they are not known. `minOsVersion` is the oldest version of the device's system it runs on, or null.
  More kinds may come: a page leaves out one that it does not know.
- A product lists the terms that can be bought now, and a term the price in each of the shop's currencies that has one.
  `price` is what a new customer pays without a code; `listPrice` the price before a promotion; `promotionLabel` the
  promotion's own words, null without one; `priorPrice` is set when the price is a reduction announced to everyone: the
  lowest price of the 30 days before it, which the reduction is shown against.
- `months`: how long the code works. A product is sold for each length once. A price has `months` of its own: how long the
  code works for that price, the term's months and those a promotion adds. `monthlyPrice` is `price` over them, so a page
  that leads with a price a month says them with it.
- `canAutoRenew`: whether a code of the product may renew by itself. The shop's page doesn't ask for it: the customer chooses
  on the payment page. "Recurring Payment" charges them again before each term ends, until they cancel; "One-Time Payment"
  is paid once, and the code ends with its term. Where no payment method can be kept, the payment page has the one payment
  alone. False: every payment is a single one.
- `steps`: what each payment is, as in "A price" below. A page shows what a renewal costs once an offer is over.

`404 shop-not-found`: no such shop, or it is not open.

## A price

`POST /api/shops/{shopId}/quote` (anyone; with a customer's token the answer is that customer's own price)

```json
{ "termId": "01a2...", "currency": "USD", "promotionCode": "NEWS-7ACR", "renewedOrderId": null }
```

```json
{
  "currency": "USD", "listPrice": 5.00, "price": 4.00, "months": 1, "monthlyPrice": 4.00, "canAutoRenew": true,
  "steps": [ { "price": 4.00, "termCount": 1 }, { "price": 5.00, "termCount": null } ],
  "promotionId": "01a2...", "promotionLabel": "Launch: 20% off", "promotionLabelTranslations": {},
  "codeOutcome": "Applied", "codeSaving": 1.00, "codeMonths": 0, "priorPrice": null
}
```

`months` is how long the first payment's term is: the term's own months, and those an offer adds to it.

`codeSaving` and `codeMonths` are what an applied code changed: how much less is paid, and how many months more the code
works, than without it. An offer for everyone may give a part of what the code gives, so neither is the code's whole
reduction, and a code that lowers the price where such an offer added months has fewer months. `price` and `codeSaving`
together are what is paid without the code. Both are null when no code is applied, and when the code makes a later payment
dearer than it would be without it, as a code for the first term does over an offer for every term: a page says nothing of
a gain then, and `steps` say what follows.

`codeOutcome` is null when no code was sent, else one of `Applied`, `Unknown`, `NotStarted`, `Ended`, `UsedUp`,
`NotForThisPurchase`, `NotForThisBuyer`, `NotBetter`. A code that is not applied changes nothing else in the answer. A
promotion code is taken in capital or small letters alike.

`steps` are the prices term after term, where the code can renew by itself: `termCount` terms at `price`, and null for every
term from then on. Who pays once agrees to the first alone. Where the code can't renew by itself there is one step.

`renewedOrderId` is the customer's order whose code is to run on with the purchase, as in an order below; left out, the
price is a new code's. An offer gives a code as many terms as it says, whether the customer starts each payment or it is
charged by itself, so the quote counts the ones this code has had.

Refusals: `404 term-not-found`, `400 currency-not-chosen`, `404 price-not-found`, `404 order-not-found` (the order to renew
is not this customer's, or nobody is signed in).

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
- `steps`: where `canAutoRenew` is true, every payment the customer was shown, as the quote (or the window) gave them,
  however they will pay. Others by now are refused as another price is: nobody is charged later what they did not agree to.
  Left out where it is false; a page that sends them then, or leaves them out where it is true, shows another offer than
  the shop's, and is refused as well.
- Before it leads to the payment page, a page says what each choice there means: charged again, with each price and how to
  cancel, or paid once, with the day the code ends. The payment page keeps the method of a customer who chooses to be
  charged again, and asks them nothing more.
- `renewedOrderId`: the customer's order whose code is to run on with this purchase, for "Renew"; left out, a new code is
  bought. Its term is one of the same product. What the customer chooses on the payment page holds for the code from then
  on: to be charged again begins its renewal by itself, and to pay once ends one that went on before. A code has one open
  renewal at a time: a new one closes the payment page of an earlier one that was left unpaid.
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
  "renews": null,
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
  "lastTermId": null,
  "subscription": null,
  "store": null,
  "isStoreTest": false
}
```

`status`:

| Status | Meaning |
| --- | --- |
| `AwaitingPayment` | not paid yet; `paymentUrl` leads to the payment page |
| `Processing` | paid, and the code is being made |
| `Delivered` | the code is there |
| `Canceled` | not paid in time, or the money went back before a code was made |

- `paidTime` is when the order was paid; null before. `renews` is what its customer chose as they paid: true to be charged
  again, false for once; null before, and false for an order that cost nothing, which has no payment page to choose on.
- `invoice` is the order's invoice, from when it was paid: null before, and for an order that cost nothing (Invoices,
  below).
- `expirationTime` is when the code ends; null before it is delivered, and for a code whose time starts at its first use.
- `paymentUrl` is null once the order is paid or canceled.
- `renewedOrderId` is set for an order that renews a code: the order that the code came with. `openRenewalId` is such an
  order by hand that still waits for its payment or for the code to run on, told with the code it renews.
- `lastTermId` is the term that was last paid for the order's code, by hand or by itself: the one to offer for its next
  payment. Null before the first one.
- `subscription` says how the code is renewed by itself (below), and is null for a code that isn't.
- `store` is `GooglePlay` or `AppStore` for what the customer bought in the shop's own app, which that store charges for: it has no invoice of the shop's, and is
  renewed and canceled at the store alone. Null for an order of the shop's own. `isStoreTest` is true for one that was paid with the store's test money.

Refusals: `409 order-price-changed`, `409 order-not-offered` (the term is not sold any more, or, for a renewal, is one of
another product), `409 request-id-used` (the id was used for another purchase), `503 order-not-available` (the shop can't
deliver now: nothing was charged), `409 order-too-many` (more new orders in a few minutes than a person places: one that
waits can still be paid), `409 customer-payment-off` (the shop takes no online payment from this customer: its support says
how they can pay), `400 order-return-url-invalid` (`returnUrl` is not under the shop's address).

Refusals of a renewal, nothing charged: `409 order-code-not-started` (the code has no end yet: its time starts at its first
use), `409 order-paid-ahead` (more than the term's length is left already), `409 order-renews-already` (it renews by
itself, or an app store charges for it), `409 order-code-off` (the shop switched the code off), `409 sale-still-running` (a paid renewal of it is still on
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
renewed. `409 order-no-code`: the order is not delivered, or its code is there no more, as the shop disconnected the supplier that made it. Such a
code works to its end wherever it is typed in, but the shop can't show or renew it: a page says so, and leads to the shop's support, with no "try again".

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

## A code that was paid once

It works until `expirationTime`, and nothing is charged by itself. No order waits for its next term: a page tells the
customer that it is due, as VpnHood! SHOP does in the code's last 7 days, and leads to the checkout of `lastTermId`. There
they see that day's price, and place an order with `renewedOrderId`. The same code runs on from the day it would have ended,
or from the payment where it has ended before.

## A code that renews by itself

An order whose customer chose to be charged again has its `subscription` once its code is delivered:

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
  `renewedOrderId`, whose payment page asks anew whether to charge them again.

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

## Support

A customer writes to the shop on its own pages, and its people answer there: each question is a ticket, a conversation with a
number that both sides call it by. All of it needs the customer, who reads and writes their own tickets alone. A shop
whose `hasTickets` is false takes no new ticket, nor a message on a closed one; the ones that are open go on.

Where `hasTicketMails` is true, the customer gets a receipt of a new ticket by email, and each answer with its words, all of one
ticket in one thread. A mail leads to the ticket's page, at `{the shop's address}support/{ticketNumber}`, so the pages have it
there. Send the page's language as `Accept-Language` with what the customer writes: the mails speak it.

`POST /api/shops/{shopId}/tickets` (the customer): a new ticket, with its first message.

```json
{
  "requestId": "6f2c7e0e-...",
  "subject": null,
  "aboutId": "01a2...",
  "text": "My code stopped working today.",
  "files": [ { "fileName": "screen.png", "content": "<base64>" } ]
}
```

- `requestId`: a GUID the page makes for this message. Sent again with the same id, the same ticket is answered, so a double
  click or a lost answer never writes twice.
- `subject`: up to 250 characters. Left out, it is the beginning of the text, without a premium code that is in it.
- `aboutId`: the customer's order it is about, or null.
- `text`: 1 to 10,000 characters.
- `files`: up to 5, of 10 MB together: pictures (`.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`), `.pdf`, `.txt` and `.log`. A file has to be what
  its name says. They may be left out.

The answer is the conversation, as each of the addresses below answers but the list, the summary, `read` and a file:

```json
{
  "ticket": {
    "ticketNumber": "KQX-482913",
    "subject": "My code stopped working today.",
    "state": "Answered",
    "createdTime": "2026-12-25T09:12:40Z",
    "lastMessageTime": "2026-12-25T11:03:02Z",
    "hasNewAnswer": true,
    "aboutId": "01a2..."
  },
  "messages": [
    {
      "messageId": "01a2...",
      "isFromStaff": false,
      "authorName": "sara@example.com",
      "text": "My code stopped working today.",
      "files": [ { "fileId": "01a2...", "fileName": "screen.png", "contentType": "image/png", "size": 183204, "isDeleted": false } ],
      "createdTime": "2026-12-25T09:12:40Z"
    },
    {
      "messageId": "01a2...",
      "isFromStaff": true,
      "authorName": "Falcon VPN",
      "text": "We have switched it on again. Try it now.",
      "files": [],
      "createdTime": "2026-12-25T11:03:02Z"
    }
  ]
}
```

- `state`: `New` and `NewMessage` wait for the shop, and so does `InProgress`, which its people have begun to work on. `Answered` waits
  for nobody, and is closed by itself after two weeks. `Closed` is over, until the customer writes again. A page shows a state that it
  does not know as one that waits.
- `hasNewAnswer`: there is an answer that the customer has not read (`read`, below).
- An answer has the shop's name, never its writer's. The messages stand in the order they were written.
- A file's `contentType` is what the file itself is, whatever its name. `isDeleted`: it is gone, half a year after its ticket was closed, and its
  name alone is left.

`GET /api/shops/{shopId}/tickets?pageToken=&count=` (the customer): their tickets, the last written on first, 50 at a time at most:
`{ "tickets": [ ... ], "nextPageToken": null }`. `nextPageToken` asks for the older ones, as `pageToken`; null at the end.

`GET /api/shops/{shopId}/tickets/summary` (the customer): `{ "newAnswers": 1 }`, how many of their tickets have an answer they have not read.

`GET /api/shops/{shopId}/tickets/{ticketNumber}` (the customer): one conversation. `404 ticket-not-found`.

`POST /api/shops/{shopId}/tickets/{ticketNumber}/messages` (the customer) `{ "requestId": "...", "text": "...", "files": [] }`: writes on it, as a new
ticket's first message. An answered or a closed ticket waits for the shop again.

`POST /api/shops/{shopId}/tickets/{ticketNumber}/close` (the customer) `{ "seenMessageTime": "2026-12-25T11:03:02Z" }`: the customer needs no more
answer. `seenMessageTime` is the last message that the page showed: `409 ticket-changed` where a newer one is there, which the page then shows.

`POST /api/shops/{shopId}/tickets/{ticketNumber}/read` (the customer) `{ "seenMessageTime": "2026-12-25T11:03:02Z" }`: the customer has read it, up to the
last message that the page showed. 204.

`GET /api/shops/{shopId}/tickets/{ticketNumber}/files/{fileId}` (the customer): the file's bytes, as `application/octet-stream`, for a page to show or save.
`404 ticket-not-found` for one that is gone.

Refusals, with nothing written: `400 ticket-invalid` (no text, or one that is too long), `400 ticket-file-invalid` (too many files, too large, of another kind, or not
what its name says), `404 order-not-found` (`aboutId` is no order of theirs), `409 ticket-off` (`hasTickets` is false), `409 ticket-too-many-open` (10
tickets that wait for an answer, and 2 for who has never paid; a closed one that is written on takes a place too), `409 ticket-too-many-messages` (30 in an hour, or twice as many new tickets in a day as may wait), `409 ticket-too-many-files` (50 MB in a day), `409 ticket-full` (300
messages: a new ticket goes on), `409 request-id-used` (the id was used for another message), `404 ticket-none-here` (this API has no
tickets at all), `503 ticket-unavailable` (they can't be reached now).
