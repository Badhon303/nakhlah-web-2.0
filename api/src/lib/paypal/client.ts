/**
 * PayPal REST API client utility.
 *
 * Uses the Orders API v2 (one-time Dates purchases) and the Subscriptions API v1
 * (recurring plans). The deprecated Adaptive/Classic APIs are intentionally NOT used.
 *
 * All amount-bearing values are formatted server-side. Callers must pass canonical
 * prices re-fetched from the database, never client-supplied amounts.
 */

type PayPalMode = 'sandbox' | 'live'

const getMode = (): PayPalMode => (process.env.PAYPAL_MODE === 'live' ? 'live' : 'sandbox')

const getBaseUrl = (): string =>
  getMode() === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'

const getClientId = (): string => {
  const id = process.env.PAYPAL_CLIENT_ID
  if (!id) throw new Error('PAYPAL_CLIENT_ID is not configured')
  return id
}

const getClientSecret = (): string => {
  const secret = process.env.PAYPAL_CLIENT_SECRET
  if (!secret) throw new Error('PAYPAL_CLIENT_SECRET is not configured')
  return secret
}

// ---------------------------------------------------------------------------
// OAuth2 token handling with in-memory cache
// ---------------------------------------------------------------------------

interface CachedToken {
  accessToken: string
  // Absolute epoch ms at which we should consider the token stale.
  expiresAt: number
}

let tokenCache: CachedToken | null = null

// Refetch when within this many ms of expiry to avoid using a token mid-flight.
const TOKEN_EXPIRY_BUFFER_MS = 60_000

const fetchAccessToken = async (): Promise<string> => {
  const now = Date.now()
  if (tokenCache && tokenCache.expiresAt - TOKEN_EXPIRY_BUFFER_MS > now) {
    return tokenCache.accessToken
  }

  const credentials = Buffer.from(`${getClientId()}:${getClientSecret()}`).toString('base64')

  const res = await fetch(`${getBaseUrl()}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`PayPal OAuth token request failed (${res.status}): ${text}`)
  }

  const data = (await res.json()) as { access_token: string; expires_in: number }

  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + data.expires_in * 1000,
  }

  return tokenCache.accessToken
}

// ---------------------------------------------------------------------------
// Low-level request helper
// ---------------------------------------------------------------------------

interface PayPalRequestOptions {
  method?: 'GET' | 'POST'
  path: string
  body?: unknown
  /** Extra headers, e.g. PayPal-Request-Id for idempotency. */
  headers?: Record<string, string>
}

const paypalRequest = async <T = unknown>({
  method = 'POST',
  path,
  body,
  headers = {},
}: PayPalRequestOptions): Promise<T> => {
  const token = await fetchAccessToken()

  const res = await fetch(`${getBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  // Some PayPal endpoints (e.g. subscription cancel) return 204 with no body.
  const text = await res.text()
  const parsed = text ? JSON.parse(text) : undefined

  if (!res.ok) {
    throw new Error(
      `PayPal API ${method} ${path} failed (${res.status}): ${text || '<empty body>'}`,
    )
  }

  return parsed as T
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Format a decimal number to a PayPal-compatible 2-decimal string (e.g. 3 -> "3.00"). */
export const formatAmount = (value: number): string => value.toFixed(2)

// ---------------------------------------------------------------------------
// Orders API v2 (one-time Dates purchases)
// ---------------------------------------------------------------------------

export interface CreateOrderResult {
  id: string
  status: string
  links?: Array<{ href: string; rel: string; method: string }>
}

export interface CreateOrderArgs {
  amount: number
  currency: string
  /** Encodes our internal identifiers so capture can be reconciled server-side. */
  customId: string
  description?: string
  returnUrl?: string
  cancelUrl?: string
}

export const createOrder = async ({
  amount,
  currency,
  customId,
  description,
  returnUrl,
  cancelUrl,
}: CreateOrderArgs): Promise<CreateOrderResult> =>
  paypalRequest<CreateOrderResult>({
    path: '/v2/checkout/orders',
    body: {
      intent: 'CAPTURE',
      purchase_units: [
        {
          custom_id: customId,
          description,
          amount: {
            currency_code: currency,
            value: formatAmount(amount),
          },
        },
      ],
      application_context: {
        brand_name: 'Nakhlah',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    },
  })

export interface CaptureOrderResult {
  id: string
  status: string
  purchase_units?: Array<{
    custom_id?: string
    payments?: {
      captures?: Array<{
        id: string
        status: string
        custom_id?: string
        amount?: { currency_code: string; value: string }
      }>
    }
  }>
}

export const captureOrder = async (orderId: string): Promise<CaptureOrderResult> =>
  paypalRequest<CaptureOrderResult>({
    path: `/v2/checkout/orders/${orderId}/capture`,
    body: {},
  })

// ---------------------------------------------------------------------------
// Catalog Products API v1 (prerequisite for billing plans)
// ---------------------------------------------------------------------------

export interface CreateProductResult {
  id: string
  name: string
}

export const createProduct = async (args: {
  name: string
  description?: string
}): Promise<CreateProductResult> =>
  paypalRequest<CreateProductResult>({
    path: '/v1/catalogs/products',
    body: {
      name: args.name,
      description: args.description,
      type: 'SERVICE',
      category: 'SOFTWARE',
    },
  })

// ---------------------------------------------------------------------------
// Subscriptions API v1 (recurring plans)
// ---------------------------------------------------------------------------

export interface CreatePlanResult {
  id: string
  status: string
  name: string
}

export interface CreatePlanArgs {
  productId: string
  name: string
  /** 'month' | 'year' */
  interval: 'month' | 'year'
  price: number
  currency: string
}

export const createPlan = async ({
  productId,
  name,
  interval,
  price,
  currency,
}: CreatePlanArgs): Promise<CreatePlanResult> =>
  paypalRequest<CreatePlanResult>({
    path: '/v1/billing/plans',
    body: {
      product_id: productId,
      name,
      status: 'ACTIVE',
      billing_cycles: [
        {
          frequency: {
            interval_unit: interval === 'year' ? 'YEAR' : 'MONTH',
            interval_count: 1,
          },
          tenure_type: 'REGULAR',
          sequence: 1,
          // 0 = infinite cycles until cancelled
          total_cycles: 0,
          pricing_scheme: {
            fixed_price: {
              value: formatAmount(price),
              currency_code: currency,
            },
          },
        },
      ],
      payment_preferences: {
        auto_bill_outstanding: true,
        setup_fee_failure_action: 'CONTINUE',
        payment_failure_threshold: 3,
      },
    },
  })

export interface CreateSubscriptionResult {
  id: string
  status: string
  links?: Array<{ href: string; rel: string; method: string }>
}

export interface CreateSubscriptionArgs {
  planId: string
  /** Encodes our internal user id for webhook reconciliation. */
  customId: string
  returnUrl?: string
  cancelUrl?: string
}

export const createBillingSubscription = async ({
  planId,
  customId,
  returnUrl,
  cancelUrl,
}: CreateSubscriptionArgs): Promise<CreateSubscriptionResult> =>
  paypalRequest<CreateSubscriptionResult>({
    path: '/v1/billing/subscriptions',
    body: {
      plan_id: planId,
      custom_id: customId,
      application_context: {
        shipping_preference: 'NO_SHIPPING',
        user_action: 'SUBSCRIBE_NOW',
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    },
  })

export const cancelBillingSubscription = async (
  subscriptionId: string,
  reason = 'Cancelled by user',
): Promise<void> => {
  await paypalRequest<void>({
    path: `/v1/billing/subscriptions/${subscriptionId}/cancel`,
    body: { reason },
  })
}

export interface GetSubscriptionResult {
  id: string
  status: string
  custom_id?: string
  billing_info?: {
    next_billing_time?: string
    last_payment?: { time?: string; amount?: { value: string; currency_code: string } }
  }
  start_time?: string
}

export const getBillingSubscription = async (
  subscriptionId: string,
): Promise<GetSubscriptionResult> =>
  paypalRequest<GetSubscriptionResult>({
    method: 'GET',
    path: `/v1/billing/subscriptions/${subscriptionId}`,
  })

// ---------------------------------------------------------------------------
// Webhook signature verification
// ---------------------------------------------------------------------------

export interface VerifyWebhookArgs {
  transmissionId: string
  transmissionTime: string
  certUrl: string
  authAlgo: string
  transmissionSig: string
  /** The raw parsed webhook event body. */
  webhookEvent: unknown
}

/**
 * Verifies a webhook came from PayPal using the verify-webhook-signature API.
 * Returns true only when PayPal responds with verification_status === 'SUCCESS'.
 */
export const verifyWebhookSignature = async (args: VerifyWebhookArgs): Promise<boolean> => {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID
  if (!webhookId) throw new Error('PAYPAL_WEBHOOK_ID is not configured')

  const result = await paypalRequest<{ verification_status: string }>({
    path: '/v1/notifications/verify-webhook-signature',
    body: {
      transmission_id: args.transmissionId,
      transmission_time: args.transmissionTime,
      cert_url: args.certUrl,
      auth_algo: args.authAlgo,
      transmission_sig: args.transmissionSig,
      webhook_id: webhookId,
      webhook_event: args.webhookEvent,
    },
  })

  return result.verification_status === 'SUCCESS'
}
