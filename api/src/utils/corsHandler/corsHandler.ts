// Helper to attach CORS headers for our custom endpoints
// This echoes back the origin if it's in our allow list and enables cookies
export const allowedOrigins = [
  'http://localhost:3000',
  'https://dev.nakhlah.net',
  'https://test.nakhlah.net',
  'https://uat2.nakhlah.net',
  'https://uat.nakhlah.net',
  'https://api.nakhlah.net',
  'https://app.nakhlah.net',
  'https://nakhlah.net',
  'https://www.nakhlah.net',
  'https://nakhlah-web-2-0.vercel.app',
  'https://test-api.nakhlah.net',
  'https://dev-api.nakhlah.net',
  'https://uat-api.nakhlah.net',
  'https://uat2.codemonks.dev',
]

export const buildCorsHeaders = (request?: Request) => {
  const defaultHeaders: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    // even for OPTIONS we want the browser to know it can send cookies
    'Access-Control-Allow-Credentials': 'true',
  }

  if (!request) return defaultHeaders

  const origin = request.headers.get('origin') || ''
  if (allowedOrigins.includes(origin)) {
    return {
      ...defaultHeaders,
      'Access-Control-Allow-Origin': origin,
    }
  }

  // if the origin isn't allowed, set null to explicitly deny
  return {
    ...defaultHeaders,
    'Access-Control-Allow-Origin': 'null',
  }
}
