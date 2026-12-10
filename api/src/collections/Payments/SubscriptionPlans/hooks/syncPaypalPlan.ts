import type { CollectionAfterChangeHook } from 'payload'
import { createPlan, createProduct } from '@/lib/paypal/client'

/**
 * Resolves the PayPal Product id used to group all billing plans for this app.
 *
 * Prefers the PAYPAL_PRODUCT_ID env var. If absent, lazily creates a Product on
 * PayPal once. (For production, set PAYPAL_PRODUCT_ID explicitly so the same
 * Product is reused across deploys.)
 */
let cachedProductId: string | null = null

const resolveProductId = async (): Promise<string> => {
  if (process.env.PAYPAL_PRODUCT_ID) return process.env.PAYPAL_PRODUCT_ID
  if (cachedProductId) return cachedProductId

  const product = await createProduct({
    name: process.env.PAYPAL_PRODUCT_NAME || 'Nakhlah Subscription',
    description: 'Nakhlah language learning subscription',
  })
  cachedProductId = product.id
  return product.id
}

/**
 * afterChange hook on `subscription-plans`.
 *
 * When a plan is created (or its price/interval changes) and it does not yet
 * have a PayPal Billing Plan id, create one on PayPal and persist the returned
 * id back onto the doc.
 *
 * Loop guard: we only act when `paypalPlanId` is missing, and the write-back
 * uses a `context` flag so the resulting afterChange re-trigger is a no-op.
 */
export const syncPaypalPlan: CollectionAfterChangeHook = async ({
  doc,
  req,
  operation,
  context,
  previousDoc,
}) => {
  // Avoid recursion from our own paypalPlanId write-back.
  if (context?.skipPaypalSync) return doc

  if (operation !== 'create' && operation !== 'update') return doc

  // Already synced — if price or interval changed, create a NEW PayPal plan
  // with the updated details. PayPal does not reliably update pricing on plans
  // that already have subscriptions, so we create a fresh plan and swap the ID.
  // Existing subscribers stay on the old plan at the old price; new subscribers
  // get the new plan at the new price.
  if (doc.paypalPlanId) {
    const priceChanged = Number(previousDoc?.price) !== Number(doc.price)
    const intervalChanged = previousDoc?.interval !== doc.interval

    if (operation === 'update' && previousDoc && (priceChanged || intervalChanged)) {
      try {
        const productId = await resolveProductId()
        const newPlan = await createPlan({
          productId,
          name: doc.name,
          interval: doc.interval,
          price: doc.price,
          currency: 'USD',
        })

        await req.payload.update({
          collection: 'subscription-plans',
          id: doc.id,
          data: { paypalPlanId: newPlan.id },
          req,
          context: { skipPaypalSync: true },
          overrideAccess: true,
        })

        doc.paypalPlanId = newPlan.id
      } catch (err) {
        req.payload.logger.error(
          { err, planId: doc.id },
          'Failed to create new PayPal plan after price change',
        )
      }
    }
    return doc
  }

  try {
    const productId = await resolveProductId()

    const plan = await createPlan({
      productId,
      name: doc.name,
      interval: doc.interval,
      price: doc.price,
      currency: 'USD',
    })

    await req.payload.update({
      collection: 'subscription-plans',
      id: doc.id,
      data: { paypalPlanId: plan.id },
      req,
      context: { skipPaypalSync: true },
      overrideAccess: true,
    })

    doc.paypalPlanId = plan.id
  } catch (err) {
    req.payload.logger.error({ err }, 'Failed to sync PayPal billing plan')
  }

  return doc
}
