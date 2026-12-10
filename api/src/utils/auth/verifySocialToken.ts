import { APIError } from 'payload'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const appleJWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'))

export interface VerifiedSocialIdentity {
  id: string
  email?: string
}

export default async function verifySocialToken(provider: string, token: string) {
  if (provider === 'apple') {
    const audiences = [process.env.APPLE_SERVICE_ID, process.env.APPLE_APP_ID].filter(
      (value): value is string => Boolean(value),
    )
    if (!audiences.length) {
      throw new APIError(
        'Apple login is not configured (set APPLE_SERVICE_ID or APPLE_APP_ID)',
        503,
      )
    }

    try {
      const { payload } = await jwtVerify(token, appleJWKS, {
        issuer: 'https://appleid.apple.com',
        audience: audiences,
        algorithms: ['RS256'],
      })

      if (typeof payload.sub !== 'string' || !payload.sub) {
        throw new APIError('Invalid Apple ID token', 401)
      }

      return {
        id: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
      } satisfies VerifiedSocialIdentity
    } catch (error) {
      if (error instanceof APIError) throw error
      if (error instanceof TypeError) {
        throw new APIError('Could not reach Apple to verify the ID token', 503)
      }
      throw new APIError('Invalid Apple ID token', 401)
    }
  }

  let socialUrl: string

  switch (provider) {
    case 'google':
      socialUrl = 'https://www.googleapis.com/oauth2/v3/userinfo'
      break
    case 'github':
      socialUrl = 'https://api.github.com/user'
      break
    case 'linkedin':
      socialUrl = 'https://api.linkedin.com/v2/userinfo'
      break
    default:
      return null
  }

  try {
    const response = await fetch(socialUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    })

    if (!response.ok) {
      throw new APIError('Invalid social token', 401)
    }

    const data = await response.json()

    if (provider === 'google') {
      return { id: data?.sub, email: data?.email }
    }

    if (provider === 'linkedin') {
      return { id: data?.sub, email: data?.email }
    }

    if (provider === 'github') {
      return { id: data?.id?.toString(), email: data?.email }
    }

    return null
  } catch (error: any) {
    console.error('Error verifying social token:', error)
    throw new APIError(`Error verifying social token: ${error.message}`, 500)
  }
}
