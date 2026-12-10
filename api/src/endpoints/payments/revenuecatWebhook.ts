import type { PayloadHandler, PayloadRequest } from 'payload'
import {
  sendSubscriptionActivatedEmail,
  sendSubscriptionCancelledEmail,
  sendSubscriptionRenewedEmail,
} from '@/lib/payments/sendSubscriptionEmails'
import { creditDateStock } from '@/lib/payments/creditDateStock'
import { sendDatePurchasedEmail } from '@/lib/payments/sendDatePurchasedEmail'

/**
 * POST /api/payments/revenuecat/webhook
 * Auth: shared-secret Authorization header configured in the RevenueCat
 * dashboard (Project Settings > Integrations > Webhooks). RevenueCat does not
 * sign payloads like PayPal — it simply echoes back whatever Authorization
 * header value you configure, so we compare it verbatim.
 *
 * This is the source of truth for RevenueCat-sourced subscriptions (native
 * iOS/Android via purchases-capacitor, including the RevenueCat Test Store,
 * and web via purchases-js). It mirrors the PayPal webhook's job: keep
 * `user-subscriptions` + `user-profile.isSubscribed` in sync.
 *
 * RevenueCat event reference: https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields
 */

interface RevenueCatEvent {
  id?: string
  type?: string
  app_user_id?: string
  original_app_user_id?: string
  product_id?: string
  entitlement_ids?: string[]
  store?: string
  environment?: string
  purchased_at_ms?: number
  expiration_at_ms?: number
  original_transaction_id?: string
  transaction_id?: string
  cancel_reason?: string
  period_type?: string
  price?: number
  price_in_purchased_currency?: number
  currency?: string
}

/** Human-readable payment source for receipts. */
const STORE_LABELS: Record<string, string> = {
  APP_STORE: 'App Store',
  MAC_APP_STORE: 'Mac App Store',
  PLAY_STORE: 'Google Play',
  AMAZON: 'Amazon Appstore',
  STRIPE: 'Stripe',
  PROMOTIONAL: 'Promotional',
}

const storeLabel = (store?: string): string =>
  (store && STORE_LABELS[store.toUpperCase()]) || store || 'In-app purchase'

interface RevenueCatWebhookBody {
  api_version?: string
  event?: RevenueCatEvent
}

const isoFromMs = (ms?: number): string | undefined =>
  typeof ms === 'number' ? new Date(ms).toISOString() : undefined

export const RevenueCatWebhook: PayloadHandler = async (req: PayloadRequest) => {
  const { payload } = req

  if (!req.text) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  const expectedAuth = process.env.REVENUECAT_WEBHOOK_AUTHORIZATION
  const receivedAuth = req.headers.get('authorization') || ''

  if (!expectedAuth) {
    payload.logger.error('RevenueCatWebhook: REVENUECAT_WEBHOOK_AUTHORIZATION is not configured')
    return Response.json({ error: 'Webhook not configured' }, { status: 500 })
  }

  const verified = receivedAuth === expectedAuth || receivedAuth === `Bearer ${expectedAuth}`

  const rawBody = await req.text()
  let body: RevenueCatWebhookBody
  try {
    body = JSON.parse(rawBody)
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const event = body.event || {}

  let logId: string | number | undefined
  try {
    const log = await payload.create({
      collection: 'webhook-logs',
      data: {
        source: 'revenuecat',
        eventType: event.type,
        eventId: event.id,
        verified,
        processed: false,
        payload: body as unknown as Record<string, unknown>,
      },
      overrideAccess: true,
    })
    logId = log.id
  } catch (err) {
    payload.logger.error({ err }, 'RevenueCatWebhook: failed to write webhook log')
  }

  if (!verified) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    await processEvent(req, event)

    if (logId !== undefined) {
      await payload.update({
        collection: 'webhook-logs',
        id: logId,
        data: { processed: true },
        overrideAccess: true,
      })
    }
  } catch (err) {
    payload.logger.error({ err, eventType: event.type }, 'RevenueCatWebhook: processing failed')
    if (logId !== undefined) {
      await payload.update({
        collection: 'webhook-logs',
        id: logId,
        data: { error: err instanceof Error ? err.message : String(err) },
        overrideAccess: true,
      })
    }
    // Return 200 so RevenueCat doesn't hammer retries for something we can
    // inspect manually; subscription state can be reconciled from the log.
    return Response.json({ received: true, processed: false }, { status: 200 })
  }

  return Response.json({ received: true }, { status: 200 })
}

/** Find a local user-subscriptions doc by RevenueCat original_transaction_id. */
const findLocalSubscription = async (req: PayloadRequest, originalTransactionId: string) => {
  const result = await req.payload.find({
    collection: 'user-subscriptions',
    where: { revenuecatOriginalTransactionId: { equals: originalTransactionId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs[0]
}

/** Resolve our internal plan id from a RevenueCat product id. */
const resolvePlanId = async (
  payload: PayloadRequest['payload'],
  productId?: string,
): Promise<string | undefined> => {
  if (!productId) return undefined
  const planQuery = await payload.find({
    collection: 'subscription-plans',
    where: { rcProductIds: { contains: productId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (planQuery.docs[0]) return planQuery.docs[0].id as string

  const interval = {
    monthly: 'month',
    month: 'month',
    'com.nakhlah.premium.monthly': 'month',
    yearly: 'year',
    annual: 'year',
    year: 'year',
    'com.nakhlah.premium.yearly': 'year',
  }[productId.toLowerCase()]
  if (!interval) return undefined

  const intervalPlans = await payload.find({
    collection: 'subscription-plans',
    where: {
      interval: { equals: interval },
      isActive: { equals: true },
    },
    limit: 2,
    depth: 0,
    overrideAccess: true,
  })
  return intervalPlans.docs.length === 1 ? (intervalPlans.docs[0].id as string) : undefined
}

/** Confirm the app_user_id actually maps to one of our users (avoid anonymous ids). */
const resolveUserId = async (
  payload: PayloadRequest['payload'],
  appUserId?: string,
): Promise<string | undefined> => {
  if (!appUserId || appUserId.startsWith('$RCAnonymousID:')) return undefined
  try {
    const user = await payload.findByID({
      collection: 'users',
      id: appUserId,
      depth: 0,
      overrideAccess: true,
    })
    return user?.id as string | undefined
  } catch {
    return undefined
  }
}

/** Sync the `isSubscribed` flag on the user's profile. */
const syncIsSubscribed = async (
  payload: PayloadRequest['payload'],
  userId: string,
  value: boolean,
) => {
  try {
    const profileResult = await payload.find({
      collection: 'user-profile',
      where: { user: { equals: userId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (profileResult.docs[0]) {
      await payload.update({
        collection: 'user-profile',
        id: profileResult.docs[0].id,
        data: { isSubscribed: value },
        overrideAccess: true,
      })
    }
  } catch (err) {
    payload.logger.error(
      { err },
      `RevenueCatWebhook.syncIsSubscribed: failed to update isSubscribed for user ${userId}`,
    )
  }
}

const DATE_PACKAGE_BY_PRODUCT_ID: Record<string, { packageId: string; dateAmount: number }> = {
  date_package_1: { packageId: 'date-package-1', dateAmount: 500 },
  'com.nakhlah.dates.500': { packageId: 'date-package-1', dateAmount: 500 },
  date_package_2: { packageId: 'date-package-2', dateAmount: 1000 },
  'com.nakhlah.dates.1000': { packageId: 'date-package-2', dateAmount: 1000 },
  date_package_3: { packageId: 'date-package-3', dateAmount: 2500 },
  'com.nakhlah.dates.2500': { packageId: 'date-package-3', dateAmount: 2500 },
}

const resolveDatePackage = async (payload: PayloadRequest['payload'], productId?: string) => {
  if (!productId) return undefined

  const configured = await payload.find({
    collection: 'date-packages',
    where: { rcProductIds: { contains: productId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (configured.docs[0]) return configured.docs[0]

  const known = DATE_PACKAGE_BY_PRODUCT_ID[productId]
  if (!known) return undefined

  try {
    const byId = await payload.findByID({
      collection: 'date-packages',
      id: known.packageId,
      depth: 0,
      overrideAccess: true,
    })
    if (byId) return byId
  } catch {}

  const fallback = await payload.find({
    collection: 'date-packages',
    where: {
      dateAmount: { equals: known.dateAmount },
      isActive: { equals: true },
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return fallback.docs[0]
}

const processDatePurchase = async (
  req: PayloadRequest,
  event: RevenueCatEvent,
  transactionId: string,
): Promise<void> => {
  const { payload } = req
  const userId = await resolveUserId(payload, event.app_user_id || event.original_app_user_id)
  if (!userId) {
    throw new Error(`No matching user for app_user_id ${event.app_user_id ?? '(none)'}`)
  }

  const pkg = await resolveDatePackage(payload, event.product_id)
  if (!pkg || !pkg.isActive) {
    throw new Error(
      `No active date package for RevenueCat product_id ${event.product_id ?? '(none)'}`,
    )
  }

  const existing = await payload.find({
    collection: 'date-transactions',
    where: {
      or: [
        { revenuecatTransactionId: { equals: transactionId } },
        { paypalOrderId: { equals: transactionId } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs[0]) return

  const transactionID = await payload.db.beginTransaction()
  const txReq = transactionID ? { transactionID } : undefined

  try {
    await payload.create({
      collection: 'date-transactions',
      data: {
        user: userId,
        type: 'purchase',
        amount: pkg.dateAmount,
        relatedPackage: String(pkg.id),
        paymentProvider: 'revenuecat',
        paypalOrderId: transactionId,
        revenuecatTransactionId: transactionId,
        revenuecatProductId: event.product_id,
      },
      req: txReq,
      overrideAccess: true,
    })

    const newDateStock = await creditDateStock({
      payload,
      userId,
      amount: pkg.dateAmount,
      req: txReq,
    })

    if (transactionID) await payload.db.commitTransaction(transactionID)

    sendDatePurchasedEmail(payload, userId, {
      packageName: pkg.name,
      dateAmount: pkg.dateAmount,
      price: pkg.price,
      newDateStock,
      receipt: {
        receiptNumber: transactionId,
        paidAt: isoFromMs(event.purchased_at_ms) || new Date().toISOString(),
        paymentMethod: storeLabel(event.store),
        currency: event.currency,
        items: [
          {
            description: `${pkg.name} — ${pkg.dateAmount} dates`,
            amount: event.price_in_purchased_currency ?? event.price ?? pkg.price,
          },
        ],
      },
    }).catch((err) =>
      payload.logger.error(
        { err, transactionId },
        'RevenueCatWebhook: failed to send date purchase email',
      ),
    )
  } catch (err) {
    if (transactionID) await payload.db.rollbackTransaction(transactionID)
    throw err
  }
}

const ACTIVE_EVENT_TYPES = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'PRODUCT_CHANGE',
  'TRANSFER',
])

const processEvent = async (req: PayloadRequest, event: RevenueCatEvent): Promise<void> => {
  const { payload } = req
  const eventType = event.type

  // Sent when the "Send test event" button is used in the RC dashboard.
  if (eventType === 'TEST') return

  const originalTransactionId = event.original_transaction_id || event.transaction_id
  if (!originalTransactionId) return

  if (eventType === 'NON_RENEWING_PURCHASE') {
    await processDatePurchase(req, event, originalTransactionId)
    return
  }

  if (ACTIVE_EVENT_TYPES.has(eventType || '')) {
    const userId = await resolveUserId(payload, event.app_user_id)
    if (!userId) {
      throw new Error(`No matching user for app_user_id ${event.app_user_id ?? '(none)'}`)
    }

    const planId = await resolvePlanId(payload, event.product_id)
    const currentPeriodStart = isoFromMs(event.purchased_at_ms)
    const currentPeriodEnd = isoFromMs(event.expiration_at_ms)

    const existing = await findLocalSubscription(req, originalTransactionId)

    if (existing) {
      await payload.update({
        collection: 'user-subscriptions',
        id: existing.id,
        data: {
          status: 'active',
          cancelAtPeriodEnd: false,
          ...(planId ? { plan: planId } : {}),
          revenuecatAppUserId: event.app_user_id,
          revenuecatProductId: event.product_id,
          store: event.store,
          currentPeriodStart,
          currentPeriodEnd,
        },
        overrideAccess: true,
      })
    } else {
      if (!planId) {
        throw new Error(
          `${eventType}: no local plan for RevenueCat product_id ${event.product_id ?? '(none)'}`,
        )
      }
      await payload.create({
        collection: 'user-subscriptions',
        data: {
          user: userId,
          plan: planId,
          status: 'active',
          source: 'revenuecat',
          revenuecatOriginalTransactionId: originalTransactionId,
          revenuecatAppUserId: event.app_user_id,
          revenuecatProductId: event.product_id,
          store: event.store,
          currentPeriodStart,
          currentPeriodEnd,
          cancelAtPeriodEnd: false,
        },
        overrideAccess: true,
      })
    }
    await syncIsSubscribed(payload, userId, true)

    // INITIAL_PURCHASE gets an activation email; RENEWAL gets a receipt for
    // the recurring charge so users are never billed silently.
    if ((eventType === 'INITIAL_PURCHASE' || eventType === 'RENEWAL') && planId) {
      const planDoc = await payload.findByID({
        collection: 'subscription-plans',
        id: planId,
        depth: 0,
        overrideAccess: true,
      })

      if (planDoc) {
        // Prefer the amount the store actually charged over the local price.
        const chargedAmount = event.price_in_purchased_currency ?? event.price ?? planDoc.price

        const receipt = {
          receiptNumber: event.transaction_id || originalTransactionId,
          paidAt: currentPeriodStart || new Date().toISOString(),
          paymentMethod: storeLabel(event.store),
          currency: event.currency,
          items: [
            {
              description: `${planDoc.name} subscription${
                eventType === 'RENEWAL' ? ' renewal' : ''
              } (1 ${planDoc.interval})`,
              amount: chargedAmount,
            },
          ],
        }

        if (eventType === 'RENEWAL') {
          await sendSubscriptionRenewedEmail(payload, userId, {
            planName: planDoc.name,
            interval: planDoc.interval,
            price: chargedAmount,
            currentPeriodEnd,
            receipt,
          })
        } else {
          await sendSubscriptionActivatedEmail(payload, userId, {
            planName: planDoc.name,
            interval: planDoc.interval,
            price: planDoc.price,
            currentPeriodEnd,
            receipt,
          })
        }
      }
    }
    return
  }

  if (eventType === 'CANCELLATION') {
    const existing = await findLocalSubscription(req, originalTransactionId)
    if (!existing) return
    // Keep status active — user retains access until EXPIRATION lands.
    await payload.update({
      collection: 'user-subscriptions',
      id: existing.id,
      data: {
        cancelAtPeriodEnd: true,
        cancelledAt: existing.cancelledAt || new Date().toISOString(),
      },
      overrideAccess: true,
    })

    const cancelledUserId =
      typeof existing.user === 'object' ? (existing.user as { id: string }).id : existing.user
    const cancelledPlanDoc = await payload.findByID({
      collection: 'subscription-plans',
      id: typeof existing.plan === 'object' ? (existing.plan as { id: string }).id : existing.plan,
      depth: 0,
      overrideAccess: true,
    })
    if (cancelledUserId && cancelledPlanDoc) {
      await sendSubscriptionCancelledEmail(payload, String(cancelledUserId), {
        planName: cancelledPlanDoc.name,
        interval: cancelledPlanDoc.interval,
        price: cancelledPlanDoc.price,
        currentPeriodEnd: existing.currentPeriodEnd,
      })
    }
    return
  }

  if (eventType === 'EXPIRATION') {
    const existing = await findLocalSubscription(req, originalTransactionId)
    if (!existing) return
    await payload.update({
      collection: 'user-subscriptions',
      id: existing.id,
      data: { status: 'expired' },
      overrideAccess: true,
    })
    const userId =
      typeof existing.user === 'object' ? (existing.user as { id: string }).id : existing.user
    if (userId) await syncIsSubscribed(payload, String(userId), false)
    return
  }

  if (eventType === 'BILLING_ISSUE') {
    const existing = await findLocalSubscription(req, originalTransactionId)
    if (!existing) return
    await payload.update({
      collection: 'user-subscriptions',
      id: existing.id,
      data: { status: 'past_due' },
      overrideAccess: true,
    })
    return
  }

  // Other event types (SUBSCRIPTION_PAUSED, SUBSCRIBER_ALIAS,
  // INVOICE_ISSUANCE, etc.) are logged but not processed here.
}
