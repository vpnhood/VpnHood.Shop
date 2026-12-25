# VpnHood! SHOP

The ready-made shop page for a shop of VpnHood! SELLER: the page where a seller's customers see the plans, pay, and
find their premium codes again. A premium code is 20 digits that a customer types into the VPN app.

It is a small Angular app that becomes plain static files. It runs on any static host, with no server of its own, and
it calls only the customer API ([docs/customer-api.md](docs/customer-api.md)). One build serves any shop: which shop it
shows is written in one small file beside the page.

A shop gets a look of its own without a line of code: its **design**, a small file beside the page, picks a ready-made
look, light or dark, the corners and the font, how the plans are laid out and what the checkout shows
([A shop's design](#a-shops-design)).

It is also made to be forked. A seller changes the colours, the logo, the words and the frame in one folder,
[`src/theme`](src/theme), and keeps taking updates without conflicts.

- **The plans** (`/`): the shop's products, each with its terms as cards. A product that has no price in the chosen currency
  is left out, and the list says how many are sold in another one.
- **Download** (`/download`): the shop's own app, for every device it is there for, the visitor's own first: a store's page, a
  file with the steps to install it, or a command to copy. A shop without an app of its own has no such page, and its top bar
  leads to the address that its settings give for the app, if any.
- **Checkout** (`/checkout/<term>`): what is bought, a box for a promotion code, one button that pays. An applied code has a
  line of its own in the sums: the money it saves, or the months it adds. A code in the address (`?promo=WELCOME`) is
  applied as if typed, and a link to the plans with it (`/?promo=WELCOME`) carries it there: a seller hands out a link
  instead of a code to type. The plans say that the code is checked at the checkout, never what it gives.
- **An order** (`/orders/<order>`): where the payment page sends the customer back. It waits for the payment, then shows
  the code with the three steps to use it.
- **My codes** (`/orders`): the customer's orders, the newest first.
- **Invoices** (`/invoices`): an invoice of each order the customer paid, and a credit note where money went back. Each opens on the
  payment service's page, in the shop's language, to read, print or save as a PDF; an order's page leads to its own.
- **Support** (`/support`): the customer writes to the shop, with pictures or a log, and reads the answers there. A dot on their
  initials says that there is a new one. A shop that helps elsewhere has no such page, and its footer leads to its own address.

13 languages, right to left for Arabic and Persian, light and dark as the visitor's system is, a phone first.

## Run it

Node 22.22.3 or later, or Node 24.15 or later.

```bash
npm install
```

Then two commands, each in its own terminal:

```bash
npm run mock     # a mock of the customer API on http://localhost:4311
npm start        # the shop on http://localhost:4310
```

Open <http://localhost:4310>. The mock plays the whole API in memory, with a sign-in page ("Continue as Sara") and a
payment page ("Recurring Payment", "One-Time Payment" and "Cancel") of its own. The code `WELCOME` gives 10% off.

<http://localhost:4311/mock> has the mock's switches for the unhappy paths: a price that changes, an order that is
canceled, a shop that is not there, a slow answer, and more. "answer-tickets" there answers what was written to the shop. The same switches can be set as it starts, as
`MOCK_<NAME>` in the environment: `MOCK_DELAY=1500 npm run mock` (in PowerShell: `$env:MOCK_DELAY = 1500; npm run mock`).

| Command | What it does |
| --- | --- |
| `npm start` | the shop for development, on port 4310 |
| `npm run mock` | the mock of the customer API, on port 4311 |
| `npm run build` | the static files, in `dist/` |
| `npm run preview` | serves `dist/` on port 4310 as a static host should |
| `npm test` | the unit tests |
| `npm run lint` | the code's checks |
| `npm run format` | the code in one style (Prettier) |
| `npm run walk` | a walk through the built shop in a real browser (see [Tests](#tests)) |
| `npm run words` | the texts each language still lacks |

## The config file

`public/shop.config.json` is the only place that says which shop the page shows. It is read as the page starts, so
you can change it on the host without building again.

```json
{
  "apiUrl": "https://seller.example.com",
  "shopId": "0190f5a2-7c1e-7a3b-9d4e-2f6b8c1a5e70"
}
```

- `apiUrl`: where the customer API is. The page calls `{apiUrl}/api/shops/{shopId}`.
- `shopId`: the shop's id.

Everything else comes from the API: the shop's name, colour and icon, its currencies, its products and prices, its
sign-in service, and the links in the footer.

## Make it yours

A shop's name, colour, icon and links are its settings in VpnHood! SELLER: change them there, not in the code.

For the rest, fork this repository and change the files in [`src/theme`](src/theme). Nothing else needs touching,
so your fork takes every update of the shop without conflicts.

| File | What it holds |
| --- | --- |
| `tokens.css` | the design tokens: colours of the light and the dark look, each by name, radius, spacing, fonts |
| `themes.css` | the ready-made looks that a design picks from, each a set of values over the tokens |
| `brand-mark.ts` | the brand's mark in the top bar: the shop's icon, on a dark page the one for dark pages, else the first letter of its name |
| `top-bar.ts`, `top-bar.html` | the top bar |
| `footer.ts` | the footer |
| `layout.css` | the look of the frame: the top bar, the page's column, the footer |
| `texts.ts` | your own words: a text here is shown instead of the dictionary's |
| `custom.css` | your own style rules: they come last, so they win |

How the colours work:

- The shop's colour is set at run time, as the CSS property `--shop-brand`. `tokens.css` mixes every other shade from
  it with `color-mix`, so a new colour changes the whole look.
- The app also works out the brand's readable forms: the brand as a button with white or black words on it, and the
  brand as text, in both looks. It measures your surfaces for that, so text in the brand's colour keeps a contrast of
  4.5:1 whatever you change in `tokens.css`.
- A shop without a colour takes `--shop-brand` from `tokens.css`.

Styles are plain CSS files, and no component has styles of its own: the page's security policy allows no inline
style. Put new rules in `custom.css`.

## A shop's design

A shop's look beyond its colour and icon is its design: a file, `shop.design.json`, beside the page. Without one the
shop looks as it always did.

```json
{
  "format": 1,
  "settings": {
    "theme.preset": "soft",
    "theme.mode": "dark",
    "plans.layout": "rows"
  }
}
```

| Setting | Options | What it does |
| --- | --- | --- |
| `theme.preset` | `classic`, `soft`, `sharp`, `paper` | a ready-made look: surfaces, lines, shadows and corners ([`src/theme/themes.css`](src/theme/themes.css)) |
| `theme.mode` | `auto`, `light`, `dark` | the visitor's own system, or one look for everybody |
| `theme.corners` | `auto`, `square`, `rounded`, `round` | the look's own corners, or these whatever the look |
| `theme.font` | `sans`, `serif` | one of the device's own fonts: nothing is downloaded for either |
| `theme.accent` | a colour, `#rrggbb` | a second colour, for the featured term's line and label and an offer's label; the button that buys keeps the shop's own. It is made to read on the look's surfaces, as the shop's colour is: a pale one is darkened as text, a dark one lightened |
| `header.name` | `true`, `false` | the shop's name beside its icon in the top bar. A shop without an icon always shows its name |
| `header.layout` | `start`, `center` | the shop's icon and name at the top bar's start, or in its middle where the bar's links leave the room, as on a wide screen |
| `plans.layout` | `cards`, `rows`, `switch`, `auto` | each product with its terms as cards; a product a line, for a shop with many, where a line leads to the product's own page, `/products/<id>`; a switch of the lengths that every product is sold for, over a card for each product at the chosen one (it needs two such lengths: without them a shop of up to three products shows cards, a longer one rows); or by the shop's size: cards up to three products, the switch or rows above |
| `plans.price` | `total`, `monthly` | what stands large on a term: what is paid, with its price a month under it, or the price a month, with what is paid and for how many months under it ("You pay $33.60 for 15 months"). Lines lead with the same. Only a price that says its months leads so (`months` of a price in the customer API): a promotion may add some, and a price a month beside the term's own length would not add up |
| `plans.saving` | `none`, `percent` | a longer term says what it saves a month against the product's shortest one ("Save 30%"): by the list's prices and by today's, the smaller of the two, in whole per cent and never rounded up, so an offer on either term leaves no saving standing that is not there. The product says what its savings are against |
| `plans.badge` | `best_value`, `recommended`, `none` | the words on the featured term, or its line alone. "Best value" stands only on a term that no other of its product costs less a month than: another featured one says "Recommended" |
| `languages.first` | `auto`, or one of the shop's languages | the language for a visitor whose browser's first language the shop does not speak. `auto` goes by the browser's whole list, then English, as before; a language named here is spoken to all of them, as a browser lists English after nearly every language, whoever reads it or not. A visitor's own choice from the menu comes before all |
| `checkout.code_box` | `open`, `link` | the box for a promotion code as it always was, or behind "Have a promotion code?", for a shop that seldom gives one. It opens by itself for a visitor who comes with a code |

- **What can be chosen is one list**, [`src/design/schema.json`](src/design/schema.json): groups of settings, each with
  its kind, its default and, for a choice, its options. The build hands it out as `design/schema.json`, with the labels of
  its settings as `design/labels/<language>.json`: a tool that edits designs makes its form from the build itself.
- **The kinds:** `choice` (one of the listed options), `toggle` (`true` or `false`), `color` (`#rrggbb`), `url` (an https
  address, at the sites that its setting names) and `text`, a seller's own words with the same in other languages:
  `{ "text": "…", "translations": { "fa": "…" } }`.
- **It is read as a stranger's.** A setting that the file doesn't name has its default. A value that is not what its kind
  allows is passed over, and so is an id that the build doesn't know: a design made for a later build is read by an
  earlier one. A design that can't be read, or does not come within three seconds, keeps nobody from the plans.
- **Nothing in it is a style, a script or markup.** A choice that the styles read becomes an attribute of the page's root
  (`data-theme="soft"`), and a text is shown as text.
- **Kept for good:** a setting's id, a choice's options and what they mean stay as they are once released, so a design
  that was written once goes on working. Something that works another way gets an id of its own.

A new option is its entry in `schema.json`, its label in `labels/en.json` and in the other languages' files, its place
in the list of what is released (`design.spec.ts`), and what it does: in the styles, by its attribute, or in a page, by
`inject(DesignStore).design()`.

## Languages

English, Arabic, German, Spanish, Persian, French, Hindi, Italian, Portuguese, Portuguese (Brazil), Russian, Turkish
and Chinese. The page shows in the customer's own choice from the language menu, else in the browser's language, else
in English.

- The texts are `src/dictionary/<language>.json`, one file for each language, by the same keys. English, `en.json`,
  is complete and is part of the page. Every other language is loaded when the page shows in it.
- A text that a language lacks shows in English. `npm run words` lists the texts each language still lacks, and the
  labels of a design's settings with them; `npm run words -- fa de` lists them for some languages only, and
  `npm run words -- --strict` ends with an error while a text is missing.
- A template takes a text as `{{ 'plans.choose' | t }}`, code as `i18n.t('plans.choose')`. A value goes in by name:
  `"checkout.pay": "Pay {price}"`. A sentence is one text, never glued from parts.
- Prices, dates, numbers and the length of a term ("12 months") come from the browser (`Intl`) in the page's language.
- A product's name and description, and a promotion's label, come from the API with their translations. The page
  shows the one for its language where there is one.
- Arabic and Persian run right to left. Styles use logical properties (`margin-inline`, `inset-inline`), while a
  code, a price and an order's id stay left to right.

## What renews

A seller says of each product whether its codes may renew by themselves. The shop never asks the customer: they choose on
the payment page, where they see which ways to pay can be kept.

- The plans say that it is chosen there, and a card under an offer says what a later term costs.
- The checkout says what each of the payment page's two buttons does, right above its own: Recurring Payment, with today's
  price, each later one, the day of the next payment and how to cancel, and One-Time Payment, with nothing charged later. A
  payment page that can keep no payment method has one payment alone, and the checkout says that it may be so.
- A code's own page has its renewal: the next payment and its day, "Payment method" (the payment service's own page) and
  "Cancel renewal". A refused payment method stands first there, with a way to pay at once.
- A code that does not renew by itself has "Renew": more time is bought for it, and it stays the same code. In its last 7
  days (`core/order/renewal-due.ts`) its page and My codes say that it ends soon. "Renew" leads to the length that was
  last paid.
- Where a product's codes may not renew, the checkout says that it is one payment.

The payment service's pages, where an order is paid and a payment method changed, open in the shop's language: their link
takes it as `lang` (`core/order/payment-page.ts`). Their look follows the customer's device, as the shop's does.

## Support

Whether the customers write to the shop here is the seller's choice in VpnHood! SELLER (Shop, "Support tickets").

- A question is a ticket with a number, `KQX-482913`, which both sides call it by; to the customer it is a "request". It has no subject to
  fill in: that is the beginning of the message. The customer chooses which of their orders it is about, so that nobody types a code to say
  which; from an order's page that one is chosen.
- While the shop has still to answer, the box is folded: "Add to your message". "My problem is solved" closes a request that the shop has
  answered.
- What is typed is kept in the tab until it is sent, through a failure and a new sign-in too. A message is sent once, also after a double
  click or a lost answer.
- The answer comes by email too, where the API says so (`hasTicketMails`), and the pages say so then. What the customer writes goes with the
  page's language, which those mails speak.
- A photo is drawn again in the browser before it goes, so it leaves without the place it was taken at, and a picture of more than
  1.5 MB is made smaller. A picture opens on the page; any other file is saved.
- A text with 20 digits in it gets a warning, as a premium code belongs to nobody else.
- A visitor who is not signed in, and may not be able to, finds the shop's own support address there too, if it gave one.

## Sign-in

The customers sign in at the shop's own sign-in service, which the API names: OpenID Connect, authorization code with
PKCE, with the library `oidc-client-ts`. Register these addresses for the shop's client there:

- `https://shop.example.com/auth/callback`: where the sign-in comes back to
- `https://shop.example.com/auth/signed-out`: where a sign-out comes back to
- `https://shop.example.com/auth/sign-in`: starts a sign-in by itself (`initiate_login_uri`). The service sends a customer
  there whose sign-in ended away from the shop's tab, as by a link in a mail opened on a phone

The tokens are kept in `sessionStorage`, so they go with the tab. The access token goes with the customer's calls; when
it runs out, it is renewed quietly by the refresh token. A 401 from the API leads to the sign-in page and back to the
page the customer was on. After each sign-in the shop is told who signed in, once.

The shop asks for the customer's email address alone, where their codes go, and for no name or picture
(`openid email offline_access` and the shop's own scope). A visitor who cancels at the sign-in service
(`error=access_denied`) is told so, and gets to the page they were going to if they sign in after all.

The sign-in service has to answer the page from the issuer's own origin: its description
(`/.well-known/openid-configuration`) and its token address. The page's security policy allows calls to that origin
and to the API's only.

## Host it

`npm run build` writes the static files to `dist/`. Put them on any static host, and set `shop.config.json` there.

1. **Every unknown path answers `index.html`.** The app reads the address itself, so `/orders/…` must not be a 404 of
   the host. A missing file with an extension (`.js`, `.css`, `.json`) should stay a 404.
2. **Send the security headers** in the next section.
3. **Cache by name.** The files with a hash in their name (`main-….js`, `styles-….css`) never change: cache them for a
   year. `index.html`, `shop.config.json` and `dictionary/*.json` are asked for again each time (`no-cache`).
4. **Write the shared link's title and picture into `index.html`.** A chat app that shows a link runs no script, so it
   sees only what the file holds. Before you serve it, put your shop's own lines into its `<head>`:

   ```html
   <title>Falcon VPN</title>
   <meta property="og:title" content="Falcon VPN" />
   <meta property="og:description" content="Every server, on up to 5 devices." />
   <meta property="og:image" content="https://shop.example.com/share.png" />
   ```

   In a browser the app sets the tab's title and icon from the shop by itself.

5. **The shop's design, where it has one:** `shop.design.json` beside the page, as the build's own empty one is. A service
   that keeps its shops' designs writes the design into the page instead: the first frame then has the shop's look, the
   page asks for no second file, and a page and its design are never two versions.

   ```html
   <html lang="en" dir="ltr" data-theme="soft" data-mode="dark">
     <head>
       …
       <script type="application/json" id="shop-design">{"format":1,"settings":{"theme.preset":"soft","theme.mode":"dark"}}</script>
     </head>
   ```

   The attributes are the design's choices that the styles read, each as the list names it (`attribute`), and none for
   a choice at its default. In the data, write `<` as `\u003c`, and put the block in by a function where your tool's
   replacement reads `$` as a sign of its own. Where the design keeps to light or to dark (the choice that the list marks
   `scheme`), write that into the page's `color-scheme` tag too, in the place of `light dark`: a shop that is always dark
   then never starts white on a light device. `writeDesign` of `tools/serve.mjs` does all of it for its `design` option.

For a shop under a path, such as `https://example.com/shop/`, build with `npx ng build --base-href /shop/`.

On **Cloudflare Pages** and **Netlify** points 1 to 3 need nothing more: both answer `index.html` for an unknown path of
a site that has no `404.html`, and both read `_headers`, which the build puts beside the pages (`public/_headers`).
They answer the page for a missing file too; the browser refuses that as a script or a style sheet, because the
headers tell it to take a file for what it says it is (`nosniff`).

An example for nginx, in two files. The security headers are in a file of their own, because nginx drops the
`add_header` lines of an outer block wherever an inner block has one of its own:

```nginx
# /etc/nginx/shop-headers.conf
add_header Content-Security-Policy "frame-ancestors 'none'" always;
add_header X-Frame-Options "DENY" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

```nginx
server {
  root /var/www/shop;

  # a file with a hash in its name never changes
  location ~ "-[A-Za-z0-9_-]{8}\.(js|css)$" {
    include /etc/nginx/shop-headers.conf;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
  }

  # a missing file stays a 404
  location ~ "\.[a-z0-9]+$" {
    include /etc/nginx/shop-headers.conf;
    add_header Cache-Control "no-cache" always;
  }

  # every other path is a page of the shop
  location / {
    try_files $uri /index.html;
    include /etc/nginx/shop-headers.conf;
    add_header Cache-Control "no-cache" always;
  }
}
```

`tools/serve.mjs` does the same in a few lines of Node; `npm run preview` runs it.

## A preview

The same files can be a preview: the shop in a frame of a page that designs it, showing what that page says. A preview
is no shop. It calls nobody: the shop, its design and its language come by message, and nobody signs in or pays there.

- **Its host** answers `shop.config.json` with the pages that may frame it, by their origins, and sends
  `Content-Security-Policy: frame-ancestors` with those origins where a shop's host sends `'none'`:

  ```json
  { "preview": { "parents": ["https://console.example.com"] } }
  ```

  `PREVIEW_PARENTS=http://localhost:5292 npm run preview` serves the build that way here.
- **The messages** are in [`src/app/core/preview/preview-link.ts`](src/app/core/preview/preview-link.ts). The preview says
  `ready`; the page answers `open`, with what the customer API says of the shop, a design and a language; then `design`,
  `shop`, `language`, `look` and `page` change what shows, and the preview says which page is `shown`. A message counts
  only from the window that frames the preview, at an origin that its configuration names.
- **Samples:** `sample: "one"`, `"three"` or `"twelve"` shows a catalogue of that many products in the place of the shop's
  own ([`src/design/samples`](src/design/samples)), to try a layout on.
- **An address of its own**, never a shop's: a shop's host forbids every frame, and a shop's own file names no parent.
- **Its code is a file of its own**, which a page loads only once its configuration names a parent
  ([`preview-start.ts`](src/app/core/preview/preview-start.ts)): a shop's customers never get it.

## Security

- **The page's own policy.** `index.html` carries a Content-Security-Policy: scripts and styles come from the page's
  own files only, and nothing may be inline. Once the page knows its shop, it adds a second policy that allows calls
  to the API's origin and the sign-in service's origin only, and pictures from the page itself and the API, which
  serves the shop's icon. A browser applies both.
- **The host's headers.** A policy inside a page can't forbid frames, so the host sends:
  - `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY`: nobody shows the shop inside a
    frame of theirs, where a pay button could be clicked through a disguise
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`, on HTTPS
- **Nothing from the API becomes markup.** Every text is shown as text. An address from the API is used only when it
  is a web address (`https:` or `http:`).
- **Tokens** live in `sessionStorage` and are never written anywhere else.
- **Serve it over HTTPS.** The sign-in needs it, and so does Copy.

## Tests

```bash
npm test          # unit tests (Vitest): the choice of the language and the fall-back to English, prices and
                  # codes, the wait for an order, the brand's colours, the security policy, the sign-in on a call,
                  # a design read as a stranger's, a preview's messages
npm run lint
npm run build && npm run walk
```

The walk (`tools/walk.mjs`) drives the built shop in a real browser over the mock. It needs Playwright's own Chromium
once: `npx playwright install chromium`.

- It buys a code as a customer does: the plans, the code `WELCOME`, sign in, pay, the code shown, My codes, its invoice, sign out.
- It has a code renew by itself, as is chosen on the payment page, and stops it; and it pays once for another, and renews that
  one by hand in its last days.
- It writes to the shop: a question with files, its number, the answer and its dot, closed and written on again, and one about an order.
- It goes down the unhappy paths: every outcome of a promotion code, a refused price, refused orders, canceled orders,
  a wait that is given up after three minutes, a shop that is not there, a slow answer, a sign-in that has run out.
- It shows the shop in a design: each look, a shop that is always light or always dark, corners and a font apart from
  the look, an accent colour, a header without the shop's name, other words on the featured term, the code's box behind a link, the price a month first, with an offer that
  adds months too, what a longer term saves, the plans as lines, a design that can't be read, one that never comes, and
  one that the page itself carries.
- It comes to the plans by a link with a promotion code, and finds it applied at the checkout and kept on the way back.
- It frames a preview from the one page that may, tells it a shop, a sample, a design, a language and a page, and checks
  that it called nobody and that the shop itself shows in no frame.
- It takes a picture of every page: light and dark, a phone (390) and a desktop (1280), English and Persian.
- It fails for a page wider than the screen, for an error in the browser's log, for text under a contrast of 4.5:1,
  and for a bright frame in a dark system (or a dark one in a light system) from the first frame on.

The Persian in the pictures is a few test lines, `tools/fixtures`: the real texts are written by hand in
`src/dictionary`. `npm run walk -- --out pictures` chooses where the pictures go; `--only refused` runs the steps with
that word in their name; `--no-pictures` runs the checks alone; `--port 4320` serves the built shop on another port, and
`--mock-port 4321` the mock.

## The code

```text
public/shop.config.json     which shop the page shows
public/shop.design.json     the shop's design: an empty one, which a host replaces
src/design/                 what a design can choose (schema.json), its labels, and the samples a preview shows
src/index.html              the page's start: its policy, and its frame before any script runs
src/styles.css              every style, as plain files in one order
src/theme/                  what a shop changes (see "Make it yours")
src/dictionary/             the texts, one file for each language
src/styles/                 the shop's own styles: base, controls, pages
src/app/core/               the API and its types, the sign-in, the shop, the languages, formats, the wait for an order, support,
                            the design and the look it gives the page, the preview
src/app/ui/                 the few controls: icons, a menu, a page that is one message
src/app/pages/              the plans, the checkout, an order, the codes, support, the sign-in's pages, "not here"
tools/mock-api.mjs          the mock of the customer API, with its tickets in mock-tickets.mjs
tools/serve.mjs             a static host for the build: as a shop, as a shop with its design in the page, or as a preview
tools/walk.mjs              the browser walk
tools/missing-words.mjs     the texts a language lacks
docs/customer-api.md        the customer API's contract
```

Angular 22 with standalone components, signals and the built-in control flow; strict TypeScript; `HttpClient` on
`fetch`. No UI kit and no font download: the controls are written here, and the fonts are the device's own.

## License

[GNU Lesser General Public License v2.1](LICENSE) (LGPL-2.1-only), as VpnHood itself.
