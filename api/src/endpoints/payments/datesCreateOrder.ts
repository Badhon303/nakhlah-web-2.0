import type { PayloadHandler, PayloadRequest } from 'payload'
import { createOrder } from '@/lib/paypal/client'

/**
 * POST /api/payments/dates/create-order
 * Auth: logged-in user.
 * Body: { packageId }
 *
 * Starts a one-time Dates top-up purchase. The canonical price is always read
 * server-side from `date-packages`; client-supplied amounts are never trusted.
 */
export const DatesCreateOrder: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let packageId: string | undefined
  try {
    const body = await req.json()
    packageId = body?.packageId
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!packageId) {
    return Response.json({ error: 'packageId is required' }, { status: 400 })
  }

  let pkg
  try {
    pkg = await payload.findByID({
      collection: 'date-packages',
      id: packageId,
      overrideAccess: true,
    })
  } catch {
    return Response.json({ error: 'Package not found' }, { status: 404 })
  }

  if (!pkg || !pkg.isActive) {
    return Response.json({ error: 'Package is not available' }, { status: 400 })
  }

  try {
    // Build return/cancel URLs from the request origin or env overrides.
    // PayPal will auto-append ?token=<orderId>&PayerID=<payerId> to returnUrl.
    const origin =
      process.env.PAYPAL_DATES_RETURN_URL?.replace(/[?#].*$/, '') ||
      req.headers.get('origin') ||
      req.headers.get('referer')?.replace(/\/[^/]*$/, '') ||
      ''

    const returnUrl = `${origin}/dates/payment-success`
    const cancelUrl = `${origin}/dates/payment-canceled`

    const order = await createOrder({
      amount: pkg.price,
      currency: 'USD',
      // Encodes both identifiers so capture can reconcile server-side.
      customId: `${user.id}:${pkg.id}`,
      description: pkg.name,
      returnUrl,
      cancelUrl,
    })

    const approvalUrl = order.links?.find((l) => l.rel === 'approve')?.href

    return Response.json({ orderId: order.id, approvalUrl }, { status: 200 })
  } catch (err) {
    payload.logger.error({ err }, 'DatesCreateOrder: failed to create PayPal order')
    return Response.json({ error: 'Failed to create order' }, { status: 502 })
  }
}
