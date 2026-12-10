export interface ReceiptLineItem {
  description: string
  amount: number
}

export interface ReceiptDetails {
  /** Provider reference (PayPal order/sale id, RevenueCat transaction id). */
  receiptNumber: string
  /** ISO date the payment was taken. */
  paidAt: string
  /** Human-readable payment source, e.g. "PayPal" or "App Store". */
  paymentMethod: string
  items: ReceiptLineItem[]
  currency?: string
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
}

export const formatMoney = (amount: number, currency = 'USD'): string => {
  const symbol = CURRENCY_SYMBOLS[currency.toUpperCase()]
  return symbol ? `${symbol}${amount.toFixed(2)}` : `${amount.toFixed(2)} ${currency.toUpperCase()}`
}

export const formatReceiptDate = (date: string): string =>
  new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

/**
 * Renders an itemized receipt table shared by all payment emails, so every
 * charge the user is notified about doubles as a usable receipt.
 */
export const renderReceiptBlock = (receipt: ReceiptDetails): string => {
  const currency = receipt.currency || 'USD'
  const total = receipt.items.reduce((sum, item) => sum + item.amount, 0)

  const rows = receipt.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee;">${item.description}</td>
        <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee; text-align: right;">${formatMoney(
          item.amount,
          currency,
        )}</td>
      </tr>`,
    )
    .join('')

  return `
    <h5 style="margin: 30px 0 10px;">Receipt</h5>
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-bottom: 25px;">
      <tbody>
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee;"><strong>Receipt number</strong></td>
          <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee; text-align: right;">${receipt.receiptNumber}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee;"><strong>Date paid</strong></td>
          <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee; text-align: right;">${formatReceiptDate(
            receipt.paidAt,
          )}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee;"><strong>Payment method</strong></td>
          <td style="padding: 8px 0; border-bottom: 1px solid #eeeeee; text-align: right;">${receipt.paymentMethod}</td>
        </tr>
        ${rows}
        <tr>
          <td style="padding: 12px 0;"><strong>Total paid</strong></td>
          <td style="padding: 12px 0; text-align: right;"><strong>${formatMoney(total, currency)}</strong></td>
        </tr>
      </tbody>
    </table>
    <p style="font-size: 12px; color: #777777;">Please keep this receipt for your records.</p>
  `
}
