import type { CollectionConfig } from 'payload'
import { OnlyAdminAccess } from '@/utils/access/onlyAdminAccess'

import { generateForgotPasswordEmail } from '@/email/generateForgotPasswordEmail'

export const Users: CollectionConfig = {
  slug: 'users',
  labels: {
    singular: '👤 Users',
    plural: '👤 Users',
  },
  admin: {
    useAsTitle: 'email',
    hideAPIURL: process.env.NODE_ENV !== 'development' ? true : false,
    hidden: process.env.NODE_ENV !== 'development' ? true : false,
  },
  auth: {
    tokenExpiration: 60 * 60 * 24 * 30,
    cookies: {
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'None' : 'Lax',
    },
    forgotPassword: {
      generateEmailHTML: generateForgotPasswordEmail,
      generateEmailSubject: () => 'Reset your password',
    },
  },
  access: {
    read: ({ req: { user } }) => {
      if (!user) return false
      if (user.role === 'admin') return true
      return {
        id: { equals: user.id },
      }
    },
    create: OnlyAdminAccess,
    update: OnlyAdminAccess,
    delete: OnlyAdminAccess,
    admin: ({ req }) => {
      return req.user?.role !== 'user'
    },
  },
  fields: [
    // Email added by default
    {
      name: 'sid',
      type: 'text',
      label: 'Social ID',
      unique: true,
    },
    {
      name: 'provider',
      type: 'select',
      label: 'Provider',
      required: true,
      defaultValue: 'local',
      options: [
        {
          label: 'Google',
          value: 'google',
        },
        {
          label: 'Apple',
          value: 'apple',
        },
        {
          label: 'Local',
          value: 'local',
        },
      ],
    },
    {
      name: 'role',
      type: 'select',
      access: {
        update: ({ req }) => {
          return req.user?.role === 'admin'
        },
        create: ({ req }) => {
          return req.user?.role === 'admin'
        },
      },
      required: true,
      saveToJWT: true,
      defaultValue: 'user',
      options: [
        {
          label: 'Admin',
          value: 'admin',
        },
        {
          label: 'Instructor',
          value: 'instructor',
        },
        {
          label: 'Operator',
          value: 'operator',
        },
        {
          label: 'User',
          value: 'user',
        },
      ],
    },
    {
      name: 'socialMediaPictureUrl',
      type: 'text',
      label: 'Social Media Picture URL',
    },
  ],
  // Add this to your Users collection object
  endpoints: [
    {
      path: '/change-password',
      method: 'post',
      handler: async (req) => {
        const { user, payload } = req

        if (!user) {
          return Response.json({ message: 'Unauthorized' }, { status: 401 })
        }

        // Fix for ts(18048) and ts(2722)
        if (!req.json) {
          return Response.json({ message: 'Unsupported request format' }, { status: 400 })
        }

        try {
          const body = await req.json()
          const { currentPassword, newPassword } = body

          if (!currentPassword || !newPassword) {
            return Response.json({ message: 'Missing fields' }, { status: 400 })
          }

          try {
            await payload.login({
              collection: 'users',
              data: { email: user.email, password: currentPassword },
              req,
            })
          } catch (err) {
            return Response.json({ message: 'Current password incorrect' }, { status: 400 })
          }

          await payload.update({
            collection: 'users',
            id: user.id,
            data: { password: newPassword },
          })

          return Response.json({ message: 'Password changed successfully' }, { status: 200 })
        } catch (err) {
          return Response.json({ message: 'Error parsing JSON' }, { status: 400 })
        }
      },
    },
  ],
}
