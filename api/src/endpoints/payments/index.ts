import type { Endpoint } from 'payload'
import { DatesCreateOrder } from './datesCreateOrder'
import { DatesCaptureOrder } from './datesCaptureOrder'
import { SubscriptionsCreate } from './subscriptionsCreate'
import { SubscriptionsCancel } from './subscriptionsCancel'
import { SubscriptionsSwitch } from './subscriptionsSwitch'
import { PayPalWebhook } from './paypalWebhook'
import { RevenueCatWebhook } from './revenuecatWebhook'
import { MeSubscription } from './meSubscription'
import { TapConfig } from './tapConfig'
import { DatesCreateChargeTap } from './datesCreateChargeTap'
import { DatesConfirmChargeTap } from './datesConfirmChargeTap'
import { SubscriptionsCreateTap } from './subscriptionsCreateTap'
import { SubscriptionsConfirmTap } from './subscriptionsConfirmTap'
import { TapWebhook } from './tapWebhook'

/**
 * Top-level payment endpoints. Registered on the Payload config, served under
 * `/api`. Kept entirely separate from the existing user-profile endpoints.
 */
export const paymentEndpoints: Endpoint[] = [
  {
    path: '/payments/dates/create-order',
    method: 'post',
    handler: DatesCreateOrder,
  },
  {
    path: '/payments/dates/capture-order',
    method: 'post',
    handler: DatesCaptureOrder,
  },
  {
    path: '/payments/subscriptions/create',
    method: 'post',
    handler: SubscriptionsCreate,
  },
  {
    path: '/payments/subscriptions/cancel',
    method: 'post',
    handler: SubscriptionsCancel,
  },
  {
    path: '/payments/subscriptions/switch',
    method: 'post',
    handler: SubscriptionsSwitch,
  },
  {
    path: '/payments/paypal/webhook',
    method: 'post',
    handler: PayPalWebhook,
  },
  {
    path: '/payments/revenuecat/webhook',
    method: 'post',
    handler: RevenueCatWebhook,
  },
  {
    path: '/payments/me/subscription',
    method: 'get',
    handler: MeSubscription,
  },
  // Tap Payments (alternative gateway, selected explicitly by the client).
  {
    path: '/payments/tap/config',
    method: 'get',
    handler: TapConfig,
  },
  {
    path: '/payments/dates/tap/create-charge',
    method: 'post',
    handler: DatesCreateChargeTap,
  },
  {
    path: '/payments/dates/tap/confirm-charge',
    method: 'post',
    handler: DatesConfirmChargeTap,
  },
  {
    path: '/payments/subscriptions/tap/create',
    method: 'post',
    handler: SubscriptionsCreateTap,
  },
  {
    path: '/payments/subscriptions/tap/confirm',
    method: 'post',
    handler: SubscriptionsConfirmTap,
  },
  {
    path: '/payments/tap/webhook',
    method: 'post',
    handler: TapWebhook,
  },
]
