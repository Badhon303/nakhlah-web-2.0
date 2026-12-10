import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { UserAndAdminAccess } from '@/utils/access/userAndAdminAccess'

export const UserSubscriptions: CollectionConfig = {
  slug: 'user-subscriptions',
  labels: {
    singular: '🔁 User Subscription',
    plural: '🔁 User Subscriptions',
  },
  admin: {
    useAsTitle: 'paypalSubscriptionId',
    group: 'Payments',
    defaultColumns: ['user', 'plan', 'status', 'currentPeriodEnd'],
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
  },
  access: {
    // Owner or admin may read/update; create/delete are internal/admin only.
    // Subscriptions are created through the PayPal webhook flow, never raw POST.
    read: UserAndAdminAccess,
    update: UserAndAdminAccess,
    create: OnlyAdminAccess,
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
      name: 'plan',
      type: 'relationship',
      relationTo: 'subscription-plans',
      required: true,
      hasMany: false,
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Cancelled', value: 'cancelled' },
        { label: 'Expired', value: 'expired' },
        { label: 'Past Due', value: 'past_due' },
      ],
    },
    {
      name: 'source',
      type: 'select',
      required: true,
      defaultValue: 'paypal',
      options: [
        { label: 'PayPal', value: 'paypal' },
        { label: 'Tap Payments', value: 'tap' },
        { label: 'RevenueCat', value: 'revenuecat' },
      ],
      admin: {
        description: 'Which billing provider owns this subscription.',
      },
    },
    {
      name: 'paypalSubscriptionId',
      type: 'text',
      unique: true,
      index: true,
      admin: {
        condition: (data: { source?: string }) => data?.source === 'paypal',
        description: 'PayPal subscription id (PayPal-sourced subscriptions only).',
      },
    },
    {
      name: 'tapCustomerId',
      type: 'text',
      index: true,
      admin: {
        condition: (data: { source?: string }) => data?.source === 'tap',
        description: 'Tap customer id (`cus_...`), reused for every recurring charge.',
      },
    },
    {
      name: 'tapCardId',
      type: 'text',
      admin: {
        condition: (data: { source?: string }) => data?.source === 'tap',
        description:
          'Tap saved-card id (`card_...`). Must be exchanged for a fresh token before each recurring charge.',
      },
    },
    {
      name: 'tapPaymentAgreementId',
      type: 'text',
      admin: {
        condition: (data: { source?: string }) => data?.source === 'tap',
        description:
          'Tap payment agreement id (`payment_agreement_...`), required on every merchant-initiated recurring charge.',
      },
    },
    {
      name: 'revenuecatOriginalTransactionId',
      type: 'text',
      unique: true,
      index: true,
      admin: {
        condition: (data: { source?: string }) => data?.source === 'revenuecat',
        description:
          'RevenueCat original_transaction_id — stable id for the purchase used for idempotent webhook upserts.',
      },
    },
    {
      name: 'revenuecatAppUserId',
      type: 'text',
      index: true,
      admin: {
        condition: (data: { source?: string }) => data?.source === 'revenuecat',
      },
    },
    {
      name: 'revenuecatProductId',
      type: 'text',
      admin: {
        condition: (data: { source?: string }) => data?.source === 'revenuecat',
      },
    },
    {
      name: 'store',
      type: 'text',
      admin: {
        condition: (data: { source?: string }) => data?.source === 'revenuecat',
        description: 'RevenueCat store value, e.g. PLAY_STORE, APP_STORE, TEST_STORE, STRIPE.',
      },
    },
    {
      name: 'currentPeriodStart',
      type: 'date',
    },
    {
      name: 'currentPeriodEnd',
      type: 'date',
    },
    {
      name: 'cancelAtPeriodEnd',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'cancelledAt',
      type: 'date',
    },
  ],
}
