# User engagement analytics

The app uses client-side, environment-configured GA4 for traffic and coarse
engagement reporting. There is no analytics prompt, settings control, or other
monitoring interaction for end users. Clarity is intentionally not integrated
because the app is available to users under 18. No production settings or
deployment-provider configuration are committed here.

## Environment configuration

Set these in the deployment environment, not in source control. The `NEXT_PUBLIC_`
values are public browser configuration; they must never contain secrets.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_ANALYTICS_ENABLED` | Set to `true` to enable GA4 collection. |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | GA4 web measurement ID (`G-...`). |

GA4 is off when configuration is absent. Set
`NEXT_PUBLIC_ANALYTICS_ENABLED=true` and the GA4 Measurement ID to enable it.
Use separate properties and IDs for preview, local development, and production.

Microsoft's [Clarity FAQ](https://learn.microsoft.com/en-us/clarity/faq) says
Clarity shouldn't be used on websites/apps targeting users under 18. Since
Nakhla is available to minors, do not create or enable a Clarity project for
this app. No user text or session recordings should be sent to Clarity.

## Privacy behavior

- There is intentionally no end-user prompt, preference storage, or in-app
  monitoring control. Deployment flags determine whether monitoring is active.
- Google Consent Mode denies advertising storage and ad signals. Analytics
  storage is enabled only when the GA4 integration is enabled in deployment
  configuration.
- Route page views omit query strings and normalize dynamic lesson IDs.
- Learning events contain only allowlisted event names and coarse categories:
  authentication method, onboarding step/skip, lesson or quiz activity, and
  question type. They do not include account identifiers, answers, scores,
  lesson IDs, or learning text.

This technical configuration does not replace the product's privacy notice or
legal review. Confirm the lawful basis, required notices, retention, and age
eligibility before enabling a production vendor. If the applicable law or
product policy requires prior visitor consent, do not enable these integrations
without connecting an approved consent-management mechanism first. Because
the app is globally available and includes minors, confirm requirements such
as child privacy rules and parental consent before enabling production
collection. This guide is not legal advice.

## Collected events

GA4 receives:

- `page_view` once per pathname change, with query strings removed.
- `sign_up` / `login` with only the authentication method.
- `onboarding_step_complete` with step number and whether it was skipped.
- `lesson_view`, `lesson_start`, and confirmed `lesson_complete`, categorized
  as lesson or quiz.
- `practice_activity` / `quiz_activity` with only the coarse question type.

Create GA4 custom definitions for event parameters that need to appear in
reports. No historical metrics exist from this setup; dashboards begin
populating only after configuration and incoming traffic.

## Dashboard setup and validation

1. Sign in at [Google Analytics](https://analytics.google.com) with a
   company-managed Google account. Turn on 2-step verification, create the
   organization account/property, and give colleagues their own least-privilege
   access rather than sharing a password.
2. Create a GA4 property and choose its reporting time zone and currency.
   Create a **Web** data stream for the production website; copy the `G-...`
   Measurement ID. Create a separate test property/stream for local testing.
3. During account setup, review **Data sharing settings** and leave optional
   sharing off unless your organization has approved it. In property Admin,
   keep Google Signals and ads personalization disabled. Choose the shortest
   data-retention period that meets the reporting need.
4. In the web stream's **Enhanced measurement**, disable automatic page views
   (including page views based on browser-history changes); the app sends one
   normalized App Router page view itself. Disable automatic events that are
   not needed for this engagement-only purpose.
5. In **Admin → Data streams → [web stream] → Redact data**, turn on email
   redaction and configure query-parameter redaction (at least `email`, `token`,
   `code`, and any URL keys your app uses for private values). This is an extra
   safeguard; do not rely on redaction instead of not sending sensitive data.
6. To test locally, create or use a separate GA4 test property with a Web
   stream for `localhost:3000`. Add these lines to the gitignored
   `.env.local` file:

   ```env
   NEXT_PUBLIC_ANALYTICS_ENABLED=true
   NEXT_PUBLIC_GA_MEASUREMENT_ID=G-TEST_MEASUREMENT_ID
   ```

   Replace the placeholder with the test property's Measurement ID. Restart
   `pnpm dev` after changing environment variables. The development build sets
   GA4 `debug_mode`; do not use the production Measurement ID for local tests.
7. Open `http://localhost:3000`, sign in with test data, and exercise a few
   routes and learning flows. In browser DevTools → **Network**, check for the
   GA tag (`googletagmanager.com/gtag/js?id=...`) and GA event requests. Do not
   enter real learner emails, names, passwords, answers, or other private data
   while testing.
8. In GA4 **Admin → DebugView**, look for `page_view`, `login`, `sign_up`,
   `onboarding_step_complete`, and lesson/practice events. In **Reports →
   Realtime**, check that a test active user and event counts appear. A route
   navigation should generate one `page_view`; dynamic lesson IDs and query
   strings should not appear. If no data appears, check the test stream ID,
   browser privacy/ad-block extensions, and the Network tab.
9. After local verification and privacy review, add the production ID and
   enable flag to the deployment platform's environment settings. No hosting
   provider is assumed; ask the deployment owner where those settings belong.
   Deploy only through the team's approved release process.

The vendor accounts provide the visual/text reports; this implementation does
not add a monitoring dashboard to the user-facing app. GA4's Realtime view can
show incoming events shortly after they arrive, while standard reports may take
longer to populate. No historical metrics are backfilled.

The repository does not identify a confirmed hosting provider. Configure these
variables through whichever deployment platform the team uses; no deployment
or production configuration is performed by this change.
