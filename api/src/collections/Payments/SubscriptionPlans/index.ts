import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'
import { syncPaypalPlan } from './hooks/syncPaypalPlan'

export const SubscriptionPlans: CollectionConfig = {
  slug: 'subscription-plans',
  labels: {
    singular: '💳 Subscription Plan',
    plural: '💳 Subscription Plans',
  },
  admin: {
    useAsTitle: 'name',
    group: 'Payments',
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
  },
  access: {
    // Public read so the frontend can display pricing.
    read: () => true,
    create: OnlyAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
  },
  hooks: {
    afterChange: [syncPaypalPlan],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'interval',
      type: 'select',
      required: true,
      options: [
        { label: 'Monthly', value: 'month' },
        { label: 'Yearly', value: 'year' },
      ],
    },
    {
      name: 'price',
      type: 'number',
      required: true,
      min: 0,
      admin: {
        description: 'Decimal amount in the chosen currency (e.g. 9.99).',
      },
    },
    {
      name: 'paypalPlanId',
      type: 'text',
      admin: {
        // readOnly: true,
        description: 'Synced PayPal Billing Plan ID (auto-populated).',
      },
    },
    {
      name: 'rcProductIds',
      type: 'text',
      hasMany: true,
      index: true,
      admin: {
        description:
          'RevenueCat product identifier(s) that map to this plan (App Store / Google Play / Test Store / Web). Used by the RevenueCat webhook to resolve which plan a purchase belongs to.',
      },
    },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
    },
  ],
}
