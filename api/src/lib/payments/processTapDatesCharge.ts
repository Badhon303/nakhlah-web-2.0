import type { Payload, PayloadRequest } from 'payload'
import type { TapChargeResult } from '@/lib/tap/client'
import { creditDateStock } from './creditDateStock'
import { sendDatePurchasedEmail } from './sendDatePurchasedEmail'

/**
 * Shared by the Dates confirm endpoint (called right after the user's
 * redirect back from Tap) and the Tap webhook (the backup path in case the
 * browser never makes it back, e.g. it's closed mid-redirect). Both call this
 * with the same Tap charge object; it's idempotent on the Tap charge id.
 *
 * Encodes `reference.order` as `dates:{userId}:{packageId}` (set in
 * datesCreateChargeTap.ts).
 */
export const processTapDatesCharge = async (
  payload: Payload,
  charge: TapChargeResult,
  req?: PayloadRequest,
): Promise<{ alreadyProcessed: boolean; creditedDates?: number; dateStock?: number }> => {
  if (charge.status !== 'CAPTURED') {
    throw new Error(`Tap charge ${charge.id} is not captured (status: ${charge.status})`)
  }

  const orderRef = charge.reference?.order || ''
  const [kind, userId, packageId] = orderRef.split(':')
  if (kind !== 'dates' || !userId || !packageId) {
    throw new Error(`processTapDatesCharge: unexpected reference.order "${orderRef}"`)
  }

  // Idempotency guard: if we've already credited this charge, no-op.
  const existing = await payload.find({
    collection: 'date-transactions',
    where: { paypalOrderId: { equals: charge.id } },
    limit: 1,
    overrideAccess: true,
  })
  if (existing.totalDocs > 0) {
    return { alreadyProcessed: true }
  }

  const pkg = await payload.findByID({
    collection: 'date-packages',
    id: packageId,
    overrideAccess: true,
  })
  if (!pkg) throw new Error(`processTapDatesCharge: package ${packageId} not found`)

  const transactionID = await payload.db.beginTransaction()
  const txReq = transactionID ? { transactionID } : req

  try {
    await payload.create({
      collection: 'date-transactions',
      data: {
        user: userId,
        type: 'purchase',
        amount: pkg.dateAmount,
        relatedPackage: String(pkg.id),
        paymentProvider: 'tap',
        paypalOrderId: charge.id,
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

    if (transactionID) {
      await payload.db.commitTransaction(transactionID)
    }

    sendDatePurchasedEmail(payload, userId, {
      packageName: pkg.name,
      dateAmount: pkg.dateAmount,
      price: pkg.price,
      newDateStock,
      receipt: {
        receiptNumber: charge.id,
        paidAt: new Date().toISOString(),
        paymentMethod: 'Tap Payments',
        currency: charge.currency,
        items: [{ description: `${pkg.name} — ${pkg.dateAmount} dates`, amount: pkg.price }],
      },
    }).catch((err) =>
      payload.logger.error({ err, chargeId: charge.id }, 'processTapDatesCharge: failed to send email'),
    )

    return { alreadyProcessed: false, creditedDates: pkg.dateAmount, dateStock: newDateStock }
  } catch (err) {
    if (transactionID) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw err
  }
}
