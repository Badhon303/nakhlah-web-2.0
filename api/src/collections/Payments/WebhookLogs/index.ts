import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'

/**
 * Audit log of every received PayPal webhook event (raw payload + event type +
 * timestamp + verification/processing status) for debugging, even when
 * processing fails.
 */
export const WebhookLogs: CollectionConfig = {
  slug: 'webhook-logs',
  labels: {
    singular: '📜 Webhook Log',
    plural: '📜 Webhook Logs',
  },
  admin: {
    useAsTitle: 'eventType',
    group: 'Payments',
    defaultColumns: ['eventType', 'verified', 'processed', 'createdAt'],
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
  },
  access: {
    // Internal/admin only.
    read: OnlyAdminAccess,
    create: OnlyAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
  },
  fields: [
    {
      name: 'source',
      type: 'select',
      defaultValue: 'paypal',
      options: [
        { label: 'PayPal', value: 'paypal' },
        { label: 'Tap Payments', value: 'tap' },
        { label: 'RevenueCat', value: 'revenuecat' },
      ],
    },
    {
      name: 'eventType',
      type: 'text',
      index: true,
    },
    {
      name: 'eventId',
      type: 'text',
      index: true,
      admin: {
        description: 'Provider-specific event id (PayPal event id or RevenueCat event.id).',
      },
    },
    {
      name: 'paypalEventId',
      type: 'text',
      index: true,
    },
    {
      name: 'verified',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'processed',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'error',
      type: 'text',
    },
    {
      name: 'payload',
      type: 'json',
    },
  ],
}
