import type { PayloadHandler, PayloadRequest } from 'payload'
import { captureOrder, formatAmount } from '@/lib/paypal/client'
import { creditDateStock } from '@/lib/payments/creditDateStock'
import { sendDatePurchasedEmail } from '@/lib/payments/sendDatePurchasedEmail'

/**
 * POST /api/payments/dates/capture-order
 * Auth: logged-in user.
 * Body: { orderId }
 *
 * Captures a PayPal order, verifies it COMPLETED and that the captured amount
 * matches the canonical package price, then atomically:
 *   1. writes a `date-transactions` ledger row, and
 *   2. credits `gamificationStock.dateStock` via creditDateStock()
 * inside a single Postgres transaction. Idempotent on `paypalOrderId`.
 */
export const DatesCaptureOrder: PayloadHandler = async (req: PayloadRequest) => {
  const { user, payload } = req

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!req.json) {
    return Response.json({ error: 'Unsupported request format' }, { status: 400 })
  }

  let orderId: string | undefined
  try {
    const body = await req.json()
    orderId = body?.orderId
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!orderId) {
    return Response.json({ error: 'orderId is required' }, { status: 400 })
  }

  // Idempotency guard: if we've already credited this order, return success.
  const existing = await payload.find({
    collection: 'date-transactions',
    where: { paypalOrderId: { equals: orderId } },
    limit: 1,
    overrideAccess: true,
  })
  if (existing.totalDocs > 0) {
    return Response.json(
      { message: 'Order already processed', alreadyProcessed: true },
      { status: 200 },
    )
  }

  // Capture the order on PayPal.
  let capture
  try {
    capture = await captureOrder(orderId)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    payload.logger.error({ err }, 'DatesCaptureOrder: PayPal capture failed')

    if (message.includes('ORDER_NOT_APPROVED')) {
      return Response.json(
        {
          error:
            'Payment has not been approved yet. Redirect the user to the PayPal approval URL returned by create-order before calling capture.',
          code: 'ORDER_NOT_APPROVED',
        },
        { status: 400 },
      )
    }

    return Response.json({ error: 'Failed to capture order' }, { status: 502 })
  }

  if (capture.status !== 'COMPLETED') {
    return Response.json(
      { error: `Payment not completed (status: ${capture.status})` },
      { status: 400 },
    )
  }

  // Reconcile the order against our canonical data using custom_id.
  const purchaseUnit = capture.purchase_units?.[0]
  const captureDetail = purchaseUnit?.payments?.captures?.[0]
  const customId = captureDetail?.custom_id || purchaseUnit?.custom_id

  if (!customId) {
    payload.logger.error({ orderId }, 'DatesCaptureOrder: missing custom_id on capture')
    return Response.json({ error: 'Order reconciliation failed' }, { status: 400 })
  }

  const [customUserId, packageId] = customId.split(':')

  // Ensure the order belongs to the requesting user.
  if (customUserId !== String(user.id)) {
    return Response.json({ error: 'Order does not belong to this user' }, { status: 403 })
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

  // Verify the captured amount matches the canonical package price.
  const expectedValue = formatAmount(pkg.price)
  const capturedValue = captureDetail?.amount?.value
  if (capturedValue && capturedValue !== expectedValue) {
    payload.logger.error(
      { orderId, capturedValue, expectedValue },
      'DatesCaptureOrder: captured amount mismatch',
    )
    return Response.json({ error: 'Payment amount mismatch' }, { status: 400 })
  }

  // Atomically record the ledger row and credit dateStock.
  const transactionID = await payload.db.beginTransaction()
  const txReq = transactionID ? { transactionID } : undefined

  try {
    await payload.create({
      collection: 'date-transactions',
      data: {
        user: String(user.id),
        type: 'purchase',
        amount: pkg.dateAmount,
        relatedPackage: String(pkg.id),
        paypalOrderId: orderId,
      },
      req: txReq,
      overrideAccess: true,
    })

    const newDateStock = await creditDateStock({
      payload,
      userId: String(user.id),
      amount: pkg.dateAmount,
      req: txReq,
    })

    if (transactionID) {
      await payload.db.commitTransaction(transactionID)
    }

    // Queue the purchase confirmation + receipt (fire-and-forget, won't block response).
    sendDatePurchasedEmail(payload, String(user.id), {
      packageName: pkg.name,
      dateAmount: pkg.dateAmount,
      price: pkg.price,
      newDateStock,
      receipt: {
        receiptNumber: orderId,
        paidAt: new Date().toISOString(),
        paymentMethod: 'PayPal',
        items: [{ description: `${pkg.name} — ${pkg.dateAmount} dates`, amount: pkg.price }],
      },
    }).catch((err) =>
      payload.logger.error({ err, orderId }, 'DatesCaptureOrder: failed to send email'),
    )

    return Response.json(
      { message: 'Purchase completed', creditedDates: pkg.dateAmount, dateStock: newDateStock },
      { status: 200 },
    )
  } catch (err) {
    if (transactionID) {
      await payload.db.rollbackTransaction(transactionID)
    }
    payload.logger.error({ err, orderId }, 'DatesCaptureOrder: failed to credit purchase')
    return Response.json({ error: 'Failed to credit purchase' }, { status: 500 })
  }
}
