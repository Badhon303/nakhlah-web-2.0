/**
 * Tap Payments REST API client utility.
 *
 * Uses the Charges API (https://api.tap.company/v2/charges) for both one-time
 * Dates purchases and subscription billing. Tap has no native "subscription"
 * object like PayPal — recurring billing is implemented by saving the
 * customer's card on the first charge (`save_card: true`) and re-charging it
 * every period as a merchant-initiated transaction using the returned
 * `card.id` / `customer.id` / `payment_agreement.id` (see the "Recurring
 * Payments" guide: https://developers.tap.company/docs/recurring-payments).
 *
 * All amount-bearing values are formatted server-side. Callers must pass
 * canonical prices re-fetched from the database, never client-supplied amounts.
 */
import crypto from 'crypto'

const TAP_BASE_URL = 'https://api.tap.company/v2'

const getSecretKey = (): string => {
  const key = process.env.TAP_SECRET_KEY
  if (!key) throw new Error('TAP_SECRET_KEY is not configured')
  return key
}

/** Safe to expose to the frontend — used to initialize Tap's Checkout/Card SDKs. */
export const getPublicKey = (): string => {
  const key = process.env.TAP_PUBLIC_KEY
  if (!key) throw new Error('TAP_PUBLIC_KEY is not configured')
  return key
}

/** Safe to expose to the frontend. */
export const getMerchantId = (): string | undefined => process.env.TAP_MERCHANT_ID

export const getCurrency = (): string => process.env.TAP_CURRENCY || 'SAR'

// Currencies with a non-standard (non-2-dp) minor unit, per Tap's webhook docs.
const CURRENCY_DECIMALS: Record<string, number> = { BHD: 3, JOD: 3, KWD: 3, OMR: 3 }

/** Format a decimal number to Tap's currency-specific minor-unit precision. */
export const formatAmount = (value: number, currency: string = getCurrency()): string =>
  value.toFixed(CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2)

// ---------------------------------------------------------------------------
// Low-level request helper
// ---------------------------------------------------------------------------

interface TapRequestOptions {
  method?: 'GET' | 'POST'
  path: string
  body?: unknown
}

const tapRequest = async <T = unknown>({
  method = 'POST',
  path,
  body,
}: TapRequestOptions): Promise<T> => {
  const res = await fetch(`${TAP_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${getSecretKey()}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const text = await res.text()
  const parsed = text ? JSON.parse(text) : undefined

  if (!res.ok) {
    throw new Error(`Tap API ${method} ${path} failed (${res.status}): ${text || '<empty body>'}`)
  }

  return parsed as T
}

// ---------------------------------------------------------------------------
// Charges API
// ---------------------------------------------------------------------------

export interface TapCustomerInput {
  id?: string
  first_name?: string
  last_name?: string
  email?: string
  phone?: { country_code: string | number; number: string | number }
}

export interface CreateChargeArgs {
  amount: number
  currency?: string
  /** false for merchant-initiated (recurring) charges. */
  customerInitiated: boolean
  saveCard?: boolean
  threeDSecure?: boolean
  description?: string
  customer: TapCustomerInput
  /** e.g. `{ id: 'src_card' }` for a hosted-page charge, or `{ id: tokenId }` for a saved-card/recurring charge. */
  source: { id: string }
  /** Required (in addition to `source`) for merchant-initiated recurring charges. */
  paymentAgreementId?: string
  metadata?: Record<string, string>
  /** Encodes our internal identifiers so the webhook can reconcile server-side. */
  orderReference: string
  postUrl: string
  redirectUrl?: string
}

export interface TapChargeResult {
  id: string
  status: string
  amount: number
  currency: string
  transaction?: { url?: string; created?: string | number }
  redirect?: { url?: string; status?: string }
  customer?: { id: string }
  card?: { id: string }
  payment_agreement?: { id: string }
  reference?: { order?: string; gateway?: string; payment?: string }
  response?: { code?: string; message?: string }
}

export const createCharge = async ({
  amount,
  currency = getCurrency(),
  customerInitiated,
  saveCard = false,
  threeDSecure = true,
  description,
  customer,
  source,
  paymentAgreementId,
  metadata,
  orderReference,
  postUrl,
  redirectUrl,
}: CreateChargeArgs): Promise<TapChargeResult> =>
  tapRequest<TapChargeResult>({
    path: '/charges',
    body: {
      amount,
      currency,
      customer_initiated: customerInitiated,
      save_card: saveCard,
      threeDSecure,
      description,
      customer,
      source,
      ...(paymentAgreementId ? { payment_agreement: { id: paymentAgreementId } } : {}),
      metadata,
      reference: { order: orderReference, transaction: orderReference },
      receipt: { email: true, sms: false },
      post: { url: postUrl },
      redirect: { url: redirectUrl },
    },
  })

export const retrieveCharge = async (chargeId: string): Promise<TapChargeResult> =>
  tapRequest<TapChargeResult>({ method: 'GET', path: `/charges/${chargeId}` })

// ---------------------------------------------------------------------------
// Tokens API (required to reuse a saved card for a new charge/authorize)
// ---------------------------------------------------------------------------

/**
 * Saved card ids (`card_...`) cannot be used directly as a charge source —
 * Tap requires exchanging them for a single-use token (expires in 5 minutes)
 * first. See https://developers.tap.company/reference/create-a-token-from-saved-card
 */
export const createTokenFromSavedCard = async (args: {
  cardId: string
  customerId: string
}): Promise<{ id: string }> =>
  tapRequest<{ id: string }>({
    path: '/tokens',
    body: { saved_card: { card_id: args.cardId, customer_id: args.customerId } },
  })

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------

export interface TapWebhookCharge {
  id: string
  amount: number | string
  currency: string
  status: string
  reference?: { gateway?: string; payment?: string }
  transaction?: { created?: string | number }
}

/**
 * Verifies a webhook came from Tap using the `hashstring` header.
 *
 * Tap signs `x_id{id}x_amount{amount}x_currency{currency}x_gateway_reference{ref}
 * x_payment_reference{ref}x_status{status}x_created{created}` with HMAC-SHA256
 * keyed with the Secret API Key, hex-encoded.
 * See https://developers.tap.company/docs/webhook
 */
export const verifyWebhookSignature = (
  charge: TapWebhookCharge,
  hashstringHeader: string | null | undefined,
): boolean => {
  if (!hashstringHeader) return false

  const decimals = CURRENCY_DECIMALS[charge.currency?.toUpperCase()] ?? 2
  const toBeHashed =
    'x_id' +
    charge.id +
    'x_amount' +
    Number(charge.amount).toFixed(decimals) +
    'x_currency' +
    charge.currency +
    'x_gateway_reference' +
    (charge.reference?.gateway ?? '') +
    'x_payment_reference' +
    (charge.reference?.payment ?? '') +
    'x_status' +
    charge.status +
    'x_created' +
    String(charge.transaction?.created ?? '')

  const expected = crypto.createHmac('sha256', getSecretKey()).update(toBeHashed).digest('hex')

  const expectedBuf = Buffer.from(expected, 'utf8')
  const receivedBuf = Buffer.from(hashstringHeader, 'utf8')
  if (expectedBuf.length !== receivedBuf.length) return false

  return crypto.timingSafeEqual(expectedBuf, receivedBuf)
}
