import { generateEmailHTML } from './generateEmailHTML'
import { renderReceiptBlock, type ReceiptDetails } from './receiptBlock'

interface DatePurchasedEmailArgs {
  packageName: string
  dateAmount: number
  price: number
  newDateStock: number
  fullName?: string | null
  receipt?: ReceiptDetails
}

export const generateDatePurchasedEmail = async (args: DatePurchasedEmailArgs): Promise<string> => {
  const contentParts: string[] = []

  if (args.fullName) {
    contentParts.push(`<p>Hi ${args.fullName},</p>`)
  } else {
    contentParts.push('<p>Hi,</p>')
  }

  contentParts.push(
    `<p>Your purchase was successful! Here are the details:</p>`,
    `<ul>
      <li><strong>Package:</strong> ${args.packageName}</li>
      <li><strong>Dates purchased:</strong> ${args.dateAmount}</li>
      <li><strong>Price:</strong> $${args.price.toFixed(2)}</li>
      <li><strong>New balance:</strong> ${args.newDateStock} dates</li>
    </ul>`,
    `<p>Your dates have been credited to your account and are ready to use. Enjoy!</p>`,
  )

  if (args.receipt) {
    contentParts.push(renderReceiptBlock(args.receipt))
  }

  return generateEmailHTML({
    headline: 'Purchase Successful',
    content: contentParts.join('\n'),
    cta: {
      buttonLabel: 'Go to Dashboard',
      url: `${process.env.PUBLIC_SERVER_URL || ''}/dashboard`,
    },
  })
}
