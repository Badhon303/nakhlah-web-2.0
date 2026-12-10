import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'

export const DatePackages: CollectionConfig = {
  slug: 'date-packages',
  labels: {
    singular: '🌴 Dates Package',
    plural: '🌴 Dates Packages',
  },
  admin: {
    useAsTitle: 'name',
    group: 'Payments',
    defaultColumns: ['name', 'dateAmount', 'price', 'isActive', 'sortOrder'],
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
  },
  access: {
    // Public read so the frontend can display the bundles.
    read: () => true,
    create: OnlyAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
  },
  defaultSort: 'sortOrder',
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'dateAmount',
      type: 'number',
      required: true,
      min: 1,
      admin: {
        description: 'Quantity of Dates granted on purchase.',
      },
    },
    {
      name: 'price',
      type: 'number',
      required: true,
      min: 0,
      admin: {
        description: 'Decimal amount in the chosen currency (e.g. 3.00).',
      },
    },
    {
      name: 'rcProductIds',
      type: 'text',
      hasMany: true,
      index: true,
      admin: {
        description:
          'RevenueCat product identifiers for this one-time package (for example date_package_1).',
      },
    },
    {
      name: 'description',
      type: 'text',
    },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'sortOrder',
      type: 'number',
      unique: true,
      defaultValue: 0,
    },
  ],
}
