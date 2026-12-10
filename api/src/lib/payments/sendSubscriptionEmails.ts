import type { Payload } from 'payload'
import { generateSubscriptionActivatedEmail } from '@/email/generateSubscriptionActivatedEmail'
import { generateSubscriptionCancelledEmail } from '@/email/generateSubscriptionCancelledEmail'
import { generateSubscriptionRenewedEmail } from '@/email/generateSubscriptionRenewedEmail'
import type { ReceiptDetails } from '@/email/receiptBlock'
import { queueEmail } from '@/lib/email/queueEmail'
import { resolveUserDetails } from './resolveUserDetails'

interface SubscriptionDetails {
  planName: string
  interval: 'month' | 'year'
  price: number
  currentPeriodEnd?: string | null
  fullName?: string | null
  receipt?: ReceiptDetails
}

/** Send a subscription-activated email to the user. */
export const sendSubscriptionActivatedEmail = async (
  payload: Payload,
  userId: string,
  details: SubscriptionDetails,
): Promise<void> => {
  try {
    const { email, fullName } = await resolveUserDetails(payload, userId)
    if (!email) return

    const html = await generateSubscriptionActivatedEmail({
      ...details,
      fullName: fullName ?? undefined,
    })

    await queueEmail(payload, {
      to: email,
      subject: 'Your Nakhlah subscription is active',
      html,
    })
  } catch (err) {
    payload.logger.error({ err, userId }, 'sendSubscriptionActivatedEmail: failed to send email')
  }
}

/** Send a renewal receipt after a recurring subscription charge succeeds. */
export const sendSubscriptionRenewedEmail = async (
  payload: Payload,
  userId: string,
  details: SubscriptionDetails & { receipt: ReceiptDetails },
): Promise<void> => {
  try {
    const { email, fullName } = await resolveUserDetails(payload, userId)
    if (!email) return

    const html = await generateSubscriptionRenewedEmail({
      planName: details.planName,
      interval: details.interval,
      currentPeriodEnd: details.currentPeriodEnd,
      receipt: details.receipt,
      fullName: fullName ?? undefined,
    })

    await queueEmail(payload, {
      to: email,
      subject: 'Your Nakhlah subscription renewal receipt',
      html,
    })
  } catch (err) {
    payload.logger.error({ err, userId }, 'sendSubscriptionRenewedEmail: failed to send email')
  }
}

/** Send a subscription-cancelled email to the user. */
export const sendSubscriptionCancelledEmail = async (
  payload: Payload,
  userId: string,
  details: SubscriptionDetails,
): Promise<void> => {
  try {
    const { email, fullName } = await resolveUserDetails(payload, userId)
    if (!email) return

    const html = await generateSubscriptionCancelledEmail({
      ...details,
      fullName: fullName ?? undefined,
    })

    await queueEmail(payload, {
      to: email,
      subject: 'Your Nakhlah subscription has been cancelled',
      html,
    })
  } catch (err) {
    payload.logger.error({ err, userId }, 'sendSubscriptionCancelledEmail: failed to send email')
  }
}
