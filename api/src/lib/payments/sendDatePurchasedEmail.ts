import type { Payload } from 'payload'
import { generateDatePurchasedEmail } from '@/email/generateDatePurchasedEmail'
import type { ReceiptDetails } from '@/email/receiptBlock'
import { queueEmail } from '@/lib/email/queueEmail'
import { resolveUserDetails } from './resolveUserDetails'

interface DatePurchaseDetails {
  packageName: string
  dateAmount: number
  price: number
  newDateStock: number
  receipt?: ReceiptDetails
}

/** Send a date-purchase confirmation email to the user. */
export const sendDatePurchasedEmail = async (
  payload: Payload,
  userId: string,
  details: DatePurchaseDetails,
): Promise<void> => {
  try {
    const { email, fullName } = await resolveUserDetails(payload, userId)
    if (!email) return

    const html = await generateDatePurchasedEmail({
      ...details,
      fullName: fullName ?? undefined,
    })

    await queueEmail(payload, {
      to: email,
      subject: 'Your Nakhlah dates purchase receipt',
      html,
    })
  } catch (err) {
    payload.logger.error({ err, userId }, 'sendDatePurchasedEmail: failed to send email')
  }
}
