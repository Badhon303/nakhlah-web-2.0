Nakhlah

## Sign in with Apple

The `POST /api/users/social-login` endpoint accepts `provider: "apple"` and verifies the Apple ID token signature and claims against Apple's JWKS. Configure `APPLE_SERVICE_ID` with the Service ID used for web sign-in and `APPLE_APP_ID` with the iOS app's bundle identifier (`com.nakhlah.ios`); the token audience must match one of them. Set `APPLE_REDIRECT_URL` to the exact HTTPS callback URL registered for the Service ID in Apple Developer and use the same URL in the web sign-in flow. Native iOS sign-in uses Apple's AuthenticationServices sheet and the app bundle identifier as its token audience.

Production PostgreSQL databases must have the `apple` value in `enum_users_provider`. Run the migration before deploying the Apple sign-in API: from this directory, set `DATABASE_URI` to the production database and run `pnpm payload migrate`. This is a backend/database change; it does not require rebuilding the iOS app.

## Payments & Subscriptions (PayPal + Tap Payments + RevenueCat)

This backend supports three billing providers plus one-time top-ups:

- **Subscriptions** — monthly/yearly plans (`subscription-plans`), tracked per user in `user-subscriptions`. Subscriptions can be sourced from **PayPal** (web browser checkout), **Tap Payments** (web browser checkout, mainly for MENA/GCC currencies), or **RevenueCat** (native iOS/Android via the RevenueCat SDK, including the RevenueCat Test Store). The `source` field on `user-subscriptions` distinguishes them.
- **Dates top-ups** — fixed bundles (`date-packages`) that credit `gamificationStock.dateStock` on `user-profile`. Every credit is recorded in the `date-transactions` ledger and applied via the single `creditDateStock()` utility (`src/lib/payments/creditDateStock.ts`) — the only payment code allowed to write to `user-profile`.

PayPal is integrated using the **Orders API v2** (one-time) and **Subscriptions API v1** (recurring) via `src/lib/paypal/client.ts`. All amounts are re-fetched server-side; client-supplied prices are never trusted. Prices are stored as decimal numbers (e.g. `3.00`).

Tap Payments is integrated via `src/lib/tap/client.ts` using the **Charges API**. Unlike PayPal, Tap has no native subscription object — the frontend picks the gateway explicitly (separate `/tap/*` endpoints, see below), and recurring billing is implemented by saving the customer's card on the first charge (`save_card: true`) and re-charging it every period as a merchant-initiated transaction via `renewTapSubscriptionsTask` (a daily Payload job). See "Tap Payments sandbox setup" below for details.

RevenueCat purchases happen client-side (see `nakhlah-web-2.0`'s `lib/revenuecat.js`); this backend never talks to the RevenueCat SDK directly. Instead, `/api/payments/revenuecat/webhook` is the source of truth. Subscription events upsert the matching `user-subscriptions` doc + `user-profile.isSubscribed`, while `NON_RENEWING_PURCHASE` events for date packages are recorded in `date-transactions` and atomically credit `user-profile.gamificationStock.dateStock`. Date purchases are idempotent on the RevenueCat transaction id. **Each `subscription-plans` doc should have `rcProductIds` populated** with the RevenueCat/store product identifier(s) so incoming subscription events can be mapped to a plan. The three built-in date mappings are `date_package_1` → 500, `date_package_2` → 1,000, and `date_package_3` → 2,500 dates; configure `date-packages.rcProductIds` to override them.

### Environment variables

```
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=
PAYPAL_MODE=sandbox # or live
PAYPAL_PRODUCT_ID=          # optional, reuse one Catalog Product across deploys
PAYPAL_PRODUCT_NAME=Nakhlah Subscription
PAYPAL_SUBSCRIPTION_RETURN_URL=
PAYPAL_SUBSCRIPTION_CANCEL_URL=
PAYPAL_DATES_RETURN_URL=        # optional, override Dates purchase return URL (auto-detected from request origin if unset)

TAP_SECRET_KEY=
TAP_PUBLIC_KEY=              # safe to expose to the frontend (Checkout/Card SDK init)
TAP_MERCHANT_ID=             # safe to expose to the frontend
TAP_CURRENCY=USD             # default currency for Tap charges
TAP_WEBHOOK_URL=             # optional, override the auto-detected webhook post URL
TAP_DATES_RETURN_URL=        # optional, override Dates purchase return URL
TAP_SUBSCRIPTION_RETURN_URL= # optional, where Tap redirects after the first (3DS) subscription charge
TAP_ENCRYPTION_PUBLIC_KEY=   # optional, only needed for a custom card-entry SDK, not the hosted Checkout/token flow

REVENUECAT_WEBHOOK_AUTHORIZATION=   # shared secret; must match the Authorization header value configured in the RevenueCat dashboard webhook
```

### API endpoints

| Method | Path                                      | Auth                                            | Purpose                                                                                                                                                                          |
| ------ | ----------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/payments/dates/create-order`        | User                                            | Start a Dates top-up — returns `{ orderId, approvalUrl }`                                                                                                                        |
| POST   | `/api/payments/dates/capture-order`       | User                                            | Confirm payment & credit `dateStock` (call after user approves at `approvalUrl`)                                                                                                 |
| POST   | `/api/payments/subscriptions/create`      | User                                            | Start a PayPal subscription checkout                                                                                                                                             |
| POST   | `/api/payments/subscriptions/cancel`      | User                                            | Cancel own subscription (at period end). Returns `400 MANAGE_VIA_STORE` for RevenueCat-sourced subscriptions — those must be cancelled from the App Store / Google Play.         |
| POST   | `/api/payments/subscriptions/switch`      | User                                            | Switch to a different plan on the same gateway (cancel old + start new; PayPal or Tap). RevenueCat-sourced subscriptions are switched by purchasing the new plan in-app instead. |
| POST   | `/api/payments/paypal/webhook`            | PayPal (signature-verified)                     | PayPal subscription lifecycle source of truth                                                                                                                                    |
| POST   | `/api/payments/revenuecat/webhook`        | RevenueCat (shared-secret Authorization header) | RevenueCat subscription lifecycle and one-time date purchase source of truth                                                                                                     |
| GET    | `/api/payments/me/subscription`           | User                                            | Return active subscription status (any source)                                                                                                                                   |
| GET    | `/api/payments/tap/config`                | None                                            | Public Tap identifiers (`publicKey`, `merchantId`, `currency`) for initializing the frontend SDK                                                                                 |
| POST   | `/api/payments/dates/tap/create-charge`   | User                                            | Start a Dates top-up via Tap — returns `{ chargeId, approvalUrl }`                                                                                                               |
| POST   | `/api/payments/dates/tap/confirm-charge`  | User                                            | Confirm payment & credit `dateStock` (call after the user is redirected back from Tap)                                                                                           |
| POST   | `/api/payments/subscriptions/tap/create`  | User                                            | Start a Tap subscription checkout (first charge, `save_card: true`) — returns `{ chargeId, approvalUrl }`                                                                        |
| POST   | `/api/payments/subscriptions/tap/confirm` | User                                            | Activate the subscription once the first Tap charge is confirmed `CAPTURED`                                                                                                      |
| POST   | `/api/payments/tap/webhook`               | Tap (`hashstring` HMAC-SHA256 signed)           | Backup confirmation path for Dates purchases and subscription activation                                                                                                         |

### RevenueCat dashboard setup

1. Project Settings → Integrations → Webhooks → add `https://<your-api-host>/api/payments/revenuecat/webhook`.
2. Set an **Authorization header value** on the webhook and put the same string in `REVENUECAT_WEBHOOK_AUTHORIZATION`.
3. For each subscription plan in the `subscription-plans` collection, fill in `rcProductIds` with the matching RevenueCat/store product id(s) (Test Store product id while testing, real App Store/Play Store product ids for production).
4. For each date package in `date-packages`, fill in `rcProductIds` with its RevenueCat product id. The expected production ids are `date_package_1`, `date_package_2`, and `date_package_3` for the 500, 1,000, and 2,500 date packages.
5. The frontend logs the RevenueCat customer in with the app's own user id (`loginRevenueCat(userId)`), so `event.app_user_id` on incoming webhooks is expected to be a valid `users` collection id.

### Dates top-up purchase flow

The client must follow this sequence — capture will fail with `ORDER_NOT_APPROVED` if the user has not approved the payment on PayPal first:

1. `POST /api/payments/dates/create-order` with `{ packageId }` → returns `{ orderId, approvalUrl }`
2. **Redirect the user to `approvalUrl`** — PayPal shows a **"Pay Now"** button (no review step) with shipping hidden (digital purchase)
3. After payment, PayPal redirects to `{origin}/dates/payment-success?token=<orderId>&PayerID=<payerId>`
4. Frontend reads `token` from the query params and calls `POST /api/payments/dates/capture-order` with `{ orderId: token }` → credits `dateStock` and returns `{ creditedDates, dateStock }`

If the user cancels on PayPal, they are redirected to `{origin}/dates/payment-canceled`.

If capture is called before approval, the endpoint returns `400` with `{ code: 'ORDER_NOT_APPROVED' }`.

The return/cancel URLs are auto-detected from the request `Origin` header. Set `PAYPAL_DATES_RETURN_URL` to override (e.g. when testing with a separate frontend domain).

**Frontend pages needed:**

- `/dates/payment-success` — reads `?token=` and calls capture-order
- `/dates/payment-canceled` — shows cancellation message

Existing balance reads continue to use `/api/user-profile/gamification-stocks`.

### Subscription purchase flow

Subscriptions use PayPal's Subscriptions API v1 — there is **no capture step**. The webhook is the source of truth.

1. `POST /api/payments/subscriptions/create` with `{ planId }` → returns `{ subscriptionId, approvalUrl, status }`
2. **Redirect the user to `approvalUrl`** — user approves the subscription on PayPal
3. After approval, PayPal redirects the user back to `PAYPAL_SUBSCRIPTION_RETURN_URL` (set this in `.env`)
4. PayPal automatically sends a `BILLING.SUBSCRIPTION.ACTIVATED` webhook to `/api/payments/paypal/webhook`
5. The webhook creates the `user-subscriptions` record (status: `active`) — this is the **only** place the record is created
6. Frontend polls `GET /api/payments/me/subscription` until it returns `status: 'active'` (webhook may take a few seconds)

If the user cancels on PayPal, they are redirected to `PAYPAL_SUBSCRIPTION_CANCEL_URL`.

**Key difference from Dates:** Subscriptions have no capture call. The webhook is the confirmation — PayPal calls it automatically when the subscription activates. You never call the webhook yourself.

**Frontend pages needed:**

- Subscription return page — polls `GET /api/payments/me/subscription` until `active`
- Subscription cancel page — shows cancellation message

### Subscription tier switch flow

Users can switch between plans (e.g. monthly → annual) without waiting for the current period to end. `POST /api/payments/subscriptions/switch` switches within whichever gateway the user's current subscription is already on:

**PayPal:**

1. `POST /api/payments/subscriptions/switch` with `{ newPlanId }` → cancels the current PayPal subscription (cancel-at-period-end) and creates a new one
2. **Redirect the user to `approvalUrl`** — user approves the new subscription on PayPal
3. After approval, PayPal redirects back to `PAYPAL_SUBSCRIPTION_RETURN_URL`
4. The `BILLING.SUBSCRIPTION.ACTIVATED` webhook creates a new `user-subscriptions` record for the new plan
5. The old subscription remains `active` with `cancelAtPeriodEnd: true` until its period ends, then the `EXPIRED` webhook flips it to `expired`

Returns `{ oldSubscriptionId, newSubscriptionId, approvalUrl, status }`.

**Tap:**

1. `POST /api/payments/subscriptions/switch` with `{ newPlanId, source?, customer: { firstName?, lastName?, phoneCountryCode, phoneNumber } }` (same `customer`/`source` shape as `/subscriptions/tap/create`) → marks the current subscription `cancelAtPeriodEnd: true` locally (nothing to cancel remotely) and starts a brand-new `save_card` charge for the new plan
2. **Redirect the user to `approvalUrl`** for the new charge's 3DS challenge
3. After payment, Tap redirects back to `TAP_SUBSCRIPTION_RETURN_URL`
4. Frontend calls `POST /api/payments/subscriptions/tap/confirm` with `{ chargeId }` → creates the new `user-subscriptions` record (same as a fresh Tap subscription)
5. The old subscription remains `active` with `cancelAtPeriodEnd: true` until its period ends, then `renewTapSubscriptionsTask` flips it to `expired`

Returns `{ oldSubscriptionId, chargeId, approvalUrl, status }`. If the new charge fails to create after the old subscription is cancelled, the response includes `oldSubscriptionId` and an error directing the user to subscribe again.

**RevenueCat-sourced subscriptions** are switched by purchasing the new plan in-app instead — this endpoint returns `400 MANAGE_VIA_STORE` for them.

**Same-plan switch** (either gateway) returns `400` with `{ error: 'You are already on this plan' }`.

### Local testing (webhooks)

PayPal cannot reach `localhost` webhooks. Use one of:

- **ngrok** — run `ngrok http 3000`, then set the webhook URL in the PayPal dashboard to `https://<ngrok-id>.ngrok.io/api/payments/paypal/webhook`
- **PayPal sandbox webhook testing tool** — in the dashboard, go to your app → Webhooks → "Send Test Event" to simulate events manually

Every received webhook event is logged in the `webhook-logs` collection with its verification status and processing result, so you can inspect events from the admin panel.

### PayPal sandbox setup

1. **Create REST API credentials.** In the [PayPal Developer Dashboard](https://developer.paypal.com/dashboard/applications/sandbox), create a Sandbox REST app and copy its Client ID and Secret into `PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_SECRET`. Keep `PAYPAL_MODE=sandbox` while testing.
2. **Product (subscriptions only).** Billing plans require a Catalog Product. Leave `PAYPAL_PRODUCT_ID` empty to have the app auto-create one on the first plan sync, or pre-create one (POST `/v1/catalogs/products`) and set `PAYPAL_PRODUCT_ID` so the same Product is reused across deploys.
3. **Create plans.** Add a `subscription-plans` doc in the admin panel (name, `interval`, `price`). The `afterChange` hook calls PayPal to create the Billing Plan and writes the returned id back into `paypalPlanId`.
4. **Configure the webhook.** In the dashboard, add a webhook pointing to `https://<your-domain>/api/payments/paypal/webhook` and subscribe to at least:
   - `BILLING.SUBSCRIPTION.ACTIVATED`
   - `BILLING.SUBSCRIPTION.CANCELLED`
   - `BILLING.SUBSCRIPTION.SUSPENDED`
   - `BILLING.SUBSCRIPTION.EXPIRED`
   - `PAYMENT.SALE.COMPLETED`
   - `PAYMENT.SALE.DENIED`
   - `BILLING.SUBSCRIPTION.UPDATED`

   Copy the generated Webhook ID into `PAYPAL_WEBHOOK_ID`. Every received event is verified and stored in the `webhook-logs` collection for auditing.

5. **Go live.** Repeat steps 1–4 with Live credentials and set `PAYPAL_MODE=live`.

### Tap Payments sandbox setup

The frontend selects Tap explicitly — it's a separate set of `/tap/*` endpoints alongside the PayPal ones, not a fallback.

1. **Credentials.** Get your Secret Key, Public Key, and Merchant ID from the [Tap Business Dashboard](https://www.tap.company/) and set `TAP_SECRET_KEY` / `TAP_PUBLIC_KEY` / `TAP_MERCHANT_ID`. The environment (sandbox vs. live) is determined entirely by the key prefix (`sk_test_...` vs `sk_live_...`) — there's no separate mode flag.
2. **Enable Save Card (subscriptions only).** Recurring billing requires the "Save Card" feature to be activated on your merchant account — contact your Tap account manager. Without it, `save_card: true` charges won't return a reusable `card.id` / `payment_agreement.id`.
3. **Dates flow (one-time):**
   - `POST /api/payments/dates/tap/create-charge` with `{ packageId, source? }` → returns `{ chargeId, approvalUrl }`. `source` defaults to `src_all` (every payment method enabled on the Tap dashboard — cards, mada, KNET, Benefit, Apple Pay, etc.); pass `src_card` to show cards only, or a specific method id (e.g. `src_kw.knet`) to restrict further. Each non-card method must also be individually enabled on the Tap dashboard.
   - Redirect the user to `approvalUrl` (Tap's hosted 3DS/checkout page)
   - After payment, Tap redirects to `{origin}/dates/payment-success?tap_id=<chargeId>`
   - Frontend reads `tap_id` and calls `POST /api/payments/dates/tap/confirm-charge` with `{ chargeId: tap_id }` → credits `dateStock`
4. **Subscription flow:**
   - `POST /api/payments/subscriptions/tap/create` with `{ planId, source?, customer: { firstName, lastName, phoneCountryCode, phoneNumber } }` (phone is required to save the card) → returns `{ chargeId, approvalUrl }`. `source` defaults to `src_card` — merchant-initiated renewals are only reliably supported for card-based methods (Tap also documents save-card for mada); only override this if Tap has confirmed save-card + recurring works for the method you want.
   - Redirect the user to `approvalUrl` for the first charge's 3DS challenge
   - After payment, Tap redirects to `TAP_SUBSCRIPTION_RETURN_URL` (or `{origin}/subscription/payment-success`) with `?tap_id=<chargeId>`
   - Frontend calls `POST /api/payments/subscriptions/tap/confirm` with `{ chargeId: tap_id }` → activates the subscription (creates `user-subscriptions`, `source: 'tap'`)
   - Every subsequent period, `renewTapSubscriptionsTask` (runs daily) exchanges the saved card for a fresh token and fires a non-3DS merchant-initiated charge using the stored `payment_agreement.id` — no user interaction needed.
5. **Webhook (recommended, not required).** Tap posts the charge object to the URL passed in `post.url` on every charge, which this backend sets automatically to its own `/api/payments/tap/webhook` (override with `TAP_WEBHOOK_URL` if auto-detection is unreliable, e.g. behind certain proxies). Tap cannot reach `localhost` — use ngrok for local testing, same as PayPal. The webhook signature (`hashstring` header) is HMAC-SHA256 signed with `TAP_SECRET_KEY`; it's verified independently of the confirm endpoints and acts purely as a backup (e.g. the browser closes before returning from the redirect).
6. **Go live.** Repeat step 1 with your live Secret/Public keys.

### Notes

- **PayPal:** Subscriptions are created **only** via the `BILLING.SUBSCRIPTION.ACTIVATED` webhook — never from the client redirect.
- **Tap:** Dates purchases and subscription activation are credited/created from whichever of the confirm endpoint or the webhook processes the `CAPTURED` charge first — both call the same idempotent helper (`processTapDatesCharge` / `processTapSubscriptionCharge`).
- Dates purchases (both providers) are idempotent on the charge/order id, stored in `date-transactions.paypalOrderId` (a generic field name reused across providers); the ledger write + balance credit run in a single Postgres transaction.
- Cancellation uses **cancel-at-period-end**: the user keeps access until the paid period ends. For PayPal, the `CANCELLED` webhook sets `cancelAtPeriodEnd: true` and the `EXPIRED` webhook later flips `status` to `expired`. For Tap, `POST /api/payments/subscriptions/cancel` sets `cancelAtPeriodEnd: true` directly (there's no remote object to cancel), and `renewTapSubscriptionsTask` flips it to `expired` once `currentPeriodEnd` passes.
- `POST /api/payments/subscriptions/switch` works for both PayPal and Tap subscriptions, switching within the current gateway — see "Subscription tier switch flow" above for the different request/response shapes.
- The `isSubscribed` flag on `user-profile` is kept in sync by both providers: set to `true` on activation, `false` on expiration. This flag controls gamification benefits (e.g. no palm loss on wrong answers for subscribers).
- `GET /api/payments/me/subscription` prefers active subscriptions whose `currentPeriodEnd` hasn't passed yet, falling back to any `active` subscription (in case the expiry webhook/job hasn't run yet).
