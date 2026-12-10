import type { Payload } from 'payload'
import type { DatePackage, SubscriptionPlan, User, UserProfile } from '@/payload-types'

const DAY_MS = 24 * 60 * 60 * 1000

/** Builds a zero-filled array of `YYYY-MM-DD` buckets for the last `days` days (inclusive of today). */
const buildDayBuckets = (days: number): string[] => {
  const buckets: string[] = []
  const now = new Date()
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * DAY_MS)
    buckets.push(d.toISOString().split('T')[0])
  }
  return buckets
}

const dayKey = (isoDate: string): string => isoDate.split('T')[0]

type DailyCount = { date: string; count: number }
type DailyAmount = { date: string; amount: number }

/**
 * User activity report: signups, active learners, gamification engagement.
 */
async function getUserActivityReport(payload: Payload, rangeDays: number) {
  const since = new Date(Date.now() - rangeDays * DAY_MS)

  const [totalUsers, subscribedUsers, newUsersInRange, profilesInRange] = await Promise.all([
    payload.count({ collection: 'users', overrideAccess: true }),
    payload.count({
      collection: 'user-profile',
      where: { isSubscribed: { equals: true } },
      overrideAccess: true,
    }),
    payload.find({
      collection: 'users',
      where: { createdAt: { greater_than_equal: since.toISOString() } },
      select: { createdAt: true },
      limit: 10000,
      sort: 'createdAt',
      overrideAccess: true,
    }),
    payload.find({
      collection: 'user-profile',
      select: { learnerStreak: true, gamificationStock: true, createdAt: true },
      limit: 10000,
      overrideAccess: true,
    }),
  ])

  // Signups per day.
  const buckets = buildDayBuckets(rangeDays)
  const signupsByDay = new Map<string, number>(buckets.map((b) => [b, 0]))
  for (const doc of newUsersInRange.docs as Pick<User, 'createdAt'>[]) {
    const key = dayKey(doc.createdAt)
    if (signupsByDay.has(key)) signupsByDay.set(key, (signupsByDay.get(key) ?? 0) + 1)
  }
  const signupsPerDay: DailyCount[] = buckets.map((date) => ({
    date,
    count: signupsByDay.get(date) ?? 0,
  }))

  // Learner engagement, derived from the JSON streak/stock blobs.
  const activeSince = Date.now() - 7 * DAY_MS
  let activeLast7Days = 0
  let streakSum = 0
  let streakCount = 0
  let totalDateStock = 0
  let totalInjazStock = 0

  for (const doc of profilesInRange.docs as Pick<
    UserProfile,
    'learnerStreak' | 'gamificationStock'
  >[]) {
    const streak = doc.learnerStreak as
      | { lastCompletedDate?: string; currentStreak?: number }
      | undefined
    if (streak?.lastCompletedDate) {
      const lastCompleted = new Date(streak.lastCompletedDate).getTime()
      if (!Number.isNaN(lastCompleted) && lastCompleted >= activeSince) activeLast7Days += 1
    }
    if (typeof streak?.currentStreak === 'number') {
      streakSum += streak.currentStreak
      streakCount += 1
    }

    const stock = doc.gamificationStock as { dateStock?: number; injazStock?: number } | undefined
    if (typeof stock?.dateStock === 'number') totalDateStock += stock.dateStock
    if (typeof stock?.injazStock === 'number') totalInjazStock += stock.injazStock
  }

  return {
    totalUsers: totalUsers.totalDocs,
    subscribedUsers: subscribedUsers.totalDocs,
    totalProfiles: profilesInRange.totalDocs,
    newUsersInRange: newUsersInRange.totalDocs,
    activeLast7Days,
    avgCurrentStreak: streakCount > 0 ? Number((streakSum / streakCount).toFixed(1)) : 0,
    totalDateStock,
    totalInjazStock,
    signupsPerDay,
  }
}

/**
 * Payments & transactions report, built from the `date-transactions` ledger
 * (one-time Dates purchases/refunds).
 */
async function getPaymentsReport(payload: Payload, rangeDays: number) {
  const since = new Date(Date.now() - rangeDays * DAY_MS)

  const [totalTransactions, purchaseCount, refundCount, paypalCount, revenuecatCount, inRange] =
    await Promise.all([
      payload.count({ collection: 'date-transactions', overrideAccess: true }),
      payload.count({
        collection: 'date-transactions',
        where: { type: { equals: 'purchase' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'date-transactions',
        where: { type: { equals: 'refund' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'date-transactions',
        where: { paymentProvider: { equals: 'paypal' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'date-transactions',
        where: { paymentProvider: { equals: 'revenuecat' } },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'date-transactions',
        where: { createdAt: { greater_than_equal: since.toISOString() } },
        select: { createdAt: true, type: true, relatedPackage: true },
        depth: 1,
        limit: 10000,
        sort: 'createdAt',
        overrideAccess: true,
      }),
    ])

  const buckets = buildDayBuckets(rangeDays)
  const revenueByDay = new Map<string, number>(buckets.map((b) => [b, 0]))
  let revenueInRange = 0

  for (const doc of inRange.docs as Array<{
    createdAt: string
    type: 'purchase' | 'refund'
    relatedPackage?: string | DatePackage | null
  }>) {
    const pkg =
      doc.relatedPackage && typeof doc.relatedPackage === 'object' ? doc.relatedPackage : null
    const price = pkg?.price ?? 0
    const signedAmount = doc.type === 'refund' ? -price : price

    const key = dayKey(doc.createdAt)
    if (revenueByDay.has(key)) revenueByDay.set(key, (revenueByDay.get(key) ?? 0) + signedAmount)
    revenueInRange += signedAmount
  }

  const revenuePerDay: DailyAmount[] = buckets.map((date) => ({
    date,
    amount: Number((revenueByDay.get(date) ?? 0).toFixed(2)),
  }))

  return {
    totalTransactions: totalTransactions.totalDocs,
    purchaseCount: purchaseCount.totalDocs,
    refundCount: refundCount.totalDocs,
    byProvider: { paypal: paypalCount.totalDocs, revenuecat: revenuecatCount.totalDocs },
    revenueInRange: Number(revenueInRange.toFixed(2)),
    revenuePerDay,
  }
}

/**
 * Subscription & Dates-refill report: current subscription mix, estimated
 * recurring revenue, and which top-up packages are most popular.
 */
async function getSubscriptionsReport(payload: Payload, rangeDays: number) {
  const since = new Date(Date.now() - rangeDays * DAY_MS)

  const [
    totalSubs,
    activeSubs,
    cancelledSubs,
    expiredSubs,
    pastDueSubs,
    paypalSubs,
    revenuecatSubs,
    activeSubsDetailed,
    refillsInRange,
  ] = await Promise.all([
    payload.count({ collection: 'user-subscriptions', overrideAccess: true }),
    payload.count({
      collection: 'user-subscriptions',
      where: { status: { equals: 'active' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'user-subscriptions',
      where: { status: { equals: 'cancelled' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'user-subscriptions',
      where: { status: { equals: 'expired' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'user-subscriptions',
      where: { status: { equals: 'past_due' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'user-subscriptions',
      where: { source: { equals: 'paypal' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'user-subscriptions',
      where: { source: { equals: 'revenuecat' } },
      overrideAccess: true,
    }),
    payload.find({
      collection: 'user-subscriptions',
      where: { status: { equals: 'active' } },
      select: { plan: true },
      depth: 1,
      limit: 10000,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'date-transactions',
      where: {
        and: [
          { type: { equals: 'purchase' } },
          { createdAt: { greater_than_equal: since.toISOString() } },
        ],
      },
      select: { relatedPackage: true },
      depth: 1,
      limit: 10000,
      overrideAccess: true,
    }),
  ])

  // Estimated MRR + plan distribution from currently active subscriptions.
  const planCounts = new Map<string, { count: number; mrr: number }>()
  let estimatedMRR = 0
  for (const doc of activeSubsDetailed.docs as Array<{ plan: string | SubscriptionPlan }>) {
    const plan = typeof doc.plan === 'object' ? doc.plan : null
    const name = plan?.name ?? 'Unknown'
    const monthly = plan ? (plan.interval === 'year' ? plan.price / 12 : plan.price) : 0
    estimatedMRR += monthly

    const existing = planCounts.get(name) ?? { count: 0, mrr: 0 }
    existing.count += 1
    existing.mrr += monthly
    planCounts.set(name, existing)
  }

  const byPlan = Array.from(planCounts.entries()).map(([planName, v]) => ({
    planName,
    count: v.count,
    estimatedMRR: Number(v.mrr.toFixed(2)),
  }))

  // Refill (Dates top-up) package popularity.
  const packageCounts = new Map<string, { count: number; revenue: number }>()
  for (const doc of refillsInRange.docs as Array<{
    relatedPackage?: string | DatePackage | null
  }>) {
    const pkg =
      doc.relatedPackage && typeof doc.relatedPackage === 'object' ? doc.relatedPackage : null
    const name = pkg?.name ?? 'Unknown'
    const existing = packageCounts.get(name) ?? { count: 0, revenue: 0 }
    existing.count += 1
    existing.revenue += pkg?.price ?? 0
    packageCounts.set(name, existing)
  }
  const refillsByPackage = Array.from(packageCounts.entries())
    .map(([packageName, v]) => ({
      packageName,
      count: v.count,
      revenue: Number(v.revenue.toFixed(2)),
    }))
    .sort((a, b) => b.count - a.count)

  return {
    totalSubscriptions: totalSubs.totalDocs,
    byStatus: {
      active: activeSubs.totalDocs,
      cancelled: cancelledSubs.totalDocs,
      expired: expiredSubs.totalDocs,
      past_due: pastDueSubs.totalDocs,
    },
    byProvider: { paypal: paypalSubs.totalDocs, revenuecat: revenuecatSubs.totalDocs },
    estimatedMRR: Number(estimatedMRR.toFixed(2)),
    byPlan,
    refillsByPackage,
  }
}

export type ReportsData = Awaited<ReturnType<typeof getReportsData>>

/**
 * Aggregates dashboard report data across user activity, payments, and
 * subscriptions. Uses the Local API (with `overrideAccess`) since this is
 * only ever invoked from an admin-gated view.
 */
export async function getReportsData(payload: Payload, rangeDays = 30) {
  const [userActivity, payments, subscriptions] = await Promise.all([
    getUserActivityReport(payload, rangeDays),
    getPaymentsReport(payload, rangeDays),
    getSubscriptionsReport(payload, rangeDays),
  ])

  return { rangeDays, userActivity, payments, subscriptions }
}
