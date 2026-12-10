import configPromise from '@payload-config'
import { APIError, getPayload } from 'payload'
import type { User } from '@/payload-types'
import verifySocialToken, { type VerifiedSocialIdentity } from '@/utils/auth/verifySocialToken'
import { buildCorsHeaders } from '@/utils/corsHandler/corsHandler'

interface RegisterBody {
  email: string
  sid: string
  provider: 'google' | 'apple' | 'local'
  socialMediaPictureUrl?: string
  token: string
}

export const OPTIONS = async (request: Request) => {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  })
}

export const POST = async (request: Request) => {
  const payload = await getPayload({
    config: configPromise,
  })

  try {
    const { email, sid, provider, socialMediaPictureUrl, token } =
      (await request.json()) as RegisterBody

    if ((!email && provider !== 'apple') || !sid || !provider || !token) {
      throw new APIError('Missing required fields', 400)
    }

    // 1️⃣ Verify social token
    const socialIdentity = (await verifySocialToken(
      provider,
      token,
    )) as VerifiedSocialIdentity | null

    if (!socialIdentity?.id) {
      throw new APIError('Authentication failed', 401)
    }

    if (socialIdentity.id !== sid) {
      throw new APIError('Token user ID does not match provided SID', 401)
    }

    if (
      provider === 'apple' &&
      socialIdentity.email &&
      email &&
      socialIdentity.email.toLowerCase() !== email.toLowerCase()
    ) {
      throw new APIError('Token email does not match provided email', 401)
    }

    // Apple only returns the user's email on their first authorization. Look
    // up an established Apple identity by its verified subject before asking
    // for an email, so subsequent sign-ins work when Apple omits that field.
    let existingUser: User | undefined
    if (provider === 'apple') {
      const appleUsers = await payload.find({
        collection: 'users',
        where: { sid: { equals: sid } },
        limit: 1,
        overrideAccess: true,
      })
      existingUser = appleUsers.docs[0]
    }

    const verifiedEmail = (provider === 'apple' ? socialIdentity.email || email : email)
      ?.trim()
      .toLowerCase() || existingUser?.email?.trim().toLowerCase()

    if (!verifiedEmail) {
      throw new APIError('Apple ID did not provide an email for this account', 400)
    }

    // For first-time Apple sign-in, or providers that supply email every time,
    // fall back to the email lookup to link an existing account. This lookup
    // bypasses collection read access because the request is unauthenticated.
    if (!existingUser) {
      const existingUsers = await payload.find({
        collection: 'users',
        where: { email: { equals: verifiedEmail } },
        limit: 10,
        overrideAccess: true,
      })
      existingUser = existingUsers.docs.find(
        (candidate) => candidate.email?.toLowerCase() === verifiedEmail,
      )
    }

    const socialLoginSecret = process.env.SOCIAL_LOGIN_SECRET || 'SocialLoginDefaultPass123!'

    let user

    // 3️⃣ If user does not exist → create
    if (!existingUser) {
      user = await payload.create({
        collection: 'users',
        data: {
          email: verifiedEmail,
          password: socialLoginSecret,
          provider,
          role: 'user',
          sid,
          socialMediaPictureUrl,
        },
        overrideAccess: true,
      })
    } else {
      user = existingUser

      // Keep the social identity linked when an older account has no SID.
      if (!user.sid) {
        user = await payload.update({
          collection: 'users',
          id: user.id,
          data: { sid, provider, socialMediaPictureUrl },
          overrideAccess: true,
        })
      }
    }

    // Social users need the same profile document as locally registered users.
    const existingProfiles = await payload.find({
      collection: 'user-profile',
      where: { user: { equals: user.id } },
      limit: 1,
      overrideAccess: true,
    })

    if (!existingProfiles.docs.length) {
      await payload.create({
        collection: 'user-profile',
        data: { user: user.id },
        overrideAccess: true,
      })
    }

    // Login user
    const userResponse = await payload.login({
      collection: 'users',
      data: {
        email: user.email,
        password: socialLoginSecret,
      },
      req: request,
    })

    if (!userResponse?.user || !userResponse.token) {
      throw new APIError('Social login did not return a valid session', 401)
    }

    return Response.json(
      {
        message: 'Social Login successful.',
        user: userResponse.user,
        token: userResponse.token,
      },
      {
        status: 200,
        headers: buildCorsHeaders(request),
      },
    )
  } catch (error: any) {
    // Database driver errors include bound SQL parameters. Do not log the full
    // object here: user emails, Apple IDs, password hashes, and salts can be
    // present in those parameters.
    console.error('Social Login Error:', {
      name: error?.name,
      code: error?.cause?.code || error?.code,
    })

    // Payload/database errors can contain SQL and credential hashes. Only
    // expose expected API errors; keep internal details in server logs.
    const isSafeAPIError = error instanceof APIError
    const status = isSafeAPIError ? error.status || 500 : 500
    const message = isSafeAPIError ? error.message : 'An error occurred during social login.'

    return Response.json(
      {
        errors: {
          name: 'SocialLoginError',
          message,
        },
      },
      {
        status,
        headers: buildCorsHeaders(request),
      },
    )
  }
}
