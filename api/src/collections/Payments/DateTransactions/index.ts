import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { UserAndAdminAccess } from '@/utils/access/userAndAdminAccess'

/**
 * Ledger of Dates credited from paid top-ups (and refunds). This is an audit
 * trail only — it does NOT replace or duplicate `gamificationStock.dateStock`
 * on `user-profile`, which remains the single source of truth for the balance.
 *
 * It also does not track the existing earn/spend logic (daily challenges, palm
 * refill, etc.) — that stays owned by the existing user-profile code.
 */
export const DateTransactions: CollectionConfig = {
  slug: 'date-transactions',
  labels: {
    singular: '🧾 Dates Transaction',
    plural: '🧾 Dates Transactions',
  },
  admin: {
    useAsTitle: 'paypalOrderId',
    group: 'Payments',
    defaultColumns: ['user', 'type', 'amount', 'paymentProvider', 'paypalOrderId', 'createdAt'],
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
  },
  access: {
    // Owner or admin may read; writes only via internal hooks/API.
    read: UserAndAdminAccess,
    create: OnlyAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      hasMany: false,
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      options: [
        { label: 'Purchase', value: 'purchase' },
        { label: 'Refund', value: 'refund' },
      ],
    },
    {
      name: 'amount',
      type: 'number',
      required: true,
      admin: {
        description: 'Dates credited (positive) or reversed on refund (negative).',
      },
    },
    {
      name: 'relatedPackage',
      type: 'relationship',
      relationTo: 'date-packages',
      hasMany: false,
    },
    {
      name: 'paymentProvider',
      type: 'select',
      defaultValue: 'paypal',
      options: [
        { label: 'PayPal', value: 'paypal' },
        { label: 'Tap Payments', value: 'tap' },
        { label: 'RevenueCat', value: 'revenuecat' },
      ],
    },
    {
      name: 'paypalOrderId',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Primary payment idempotency key. RevenueCat rows store the transaction id here for legacy compatibility.',
      },
    },
    {
      name: 'revenuecatTransactionId',
      type: 'text',
      unique: true,
      index: true,
      admin: {
        description: 'RevenueCat transaction id for one-time purchases.',
      },
    },
    {
      name: 'revenuecatProductId',
      type: 'text',
      admin: {
        description: 'RevenueCat product id for one-time purchases.',
      },
    },
  ],
}
