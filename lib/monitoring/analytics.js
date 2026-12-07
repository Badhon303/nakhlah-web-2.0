import { normalizePagePath, sanitizeMonitoringUrl } from "./sanitize";

const GOOGLE_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
const ANALYTICS_ENABLED = process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === "true";

const EVENT_VALIDATORS = {
  sign_up: {
    method: (value) => ["password", "google"].includes(value),
  },
  login: {
    method: (value) => ["password", "google"].includes(value),
  },
  onboarding_step_complete: {
    step_number: (value) =>
      Number.isInteger(value) && value >= 1 && value <= 10,
    skipped: (value) => typeof value === "boolean",
  },
  lesson_view: {
    activity_type: (value) => ["lesson", "quiz"].includes(value),
  },
  lesson_start: {
    activity_type: (value) => ["lesson", "quiz"].includes(value),
  },
  lesson_complete: {
    activity_type: (value) => ["lesson", "quiz"].includes(value),
  },
  practice_activity: {
    question_type: (value) =>
      [
        "fill_blank",
        "mcq",
        "pair_matching",
        "sentence_making",
        "true_false",
        "word_making",
      ].includes(value),
  },
  quiz_activity: {
    question_type: (value) =>
      [
        "fill_blank",
        "mcq",
        "pair_matching",
        "sentence_making",
        "true_false",
        "word_making",
      ].includes(value),
  },
};

const GA_CONSENT_DENIED = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
};

const GA_CONSENT_GRANTED = {
  ...GA_CONSENT_DENIED,
  analytics_storage: "granted",
};

function getWindow() {
  return typeof window === "undefined" ? null : window;
}

function initializeGoogleAnalytics() {
  const browserWindow = getWindow();
  if (!browserWindow || !GOOGLE_MEASUREMENT_ID || !ANALYTICS_ENABLED) return;

  if (!browserWindow.__nakhlahGoogleAnalyticsId) {
    browserWindow.dataLayer = browserWindow.dataLayer || [];
    browserWindow.gtag =
      browserWindow.gtag ||
      function gtag() {
        browserWindow.dataLayer.push(arguments);
      };

    browserWindow.gtag("consent", "default", GA_CONSENT_DENIED);
    browserWindow.gtag("js", new Date());
    browserWindow.gtag("config", GOOGLE_MEASUREMENT_ID, {
      allow_ad_personalization_signals: false,
      allow_google_signals: false,
      debug_mode: process.env.NODE_ENV !== "production",
      send_page_view: false,
    });
    browserWindow.__nakhlahGoogleAnalyticsId = GOOGLE_MEASUREMENT_ID;

    const script = document.createElement("script");
    script.async = true;
    script.id = "nakhlah-google-analytics";
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(
      GOOGLE_MEASUREMENT_ID,
    )}`;
    script.onerror = () => {
      console.error("Unable to load the Google Analytics script.");
    };
    document.head.appendChild(script);
  }

  browserWindow.gtag("consent", "update", GA_CONSENT_GRANTED);
  browserWindow.__nakhlahGoogleAnalyticsEnabled = true;
}

export function getMonitoringCapabilities() {
  return {
    analytics: Boolean(ANALYTICS_ENABLED && GOOGLE_MEASUREMENT_ID),
  };
}

export function initializeMonitoring() {
  const browserWindow = getWindow();
  if (!browserWindow) return;

  if (getMonitoringCapabilities().analytics) {
    initializeGoogleAnalytics();
  }
}

function sanitizeEventParameters(eventName, parameters) {
  const validators = EVENT_VALIDATORS[eventName];
  if (!validators || !parameters || typeof parameters !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(validators)
      .filter(([key, isValid]) => isValid(parameters[key]))
      .map(([key]) => [key, parameters[key]]),
  );
}

export function trackPageView(pathname) {
  const browserWindow = getWindow();
  if (
    !browserWindow ||
    !browserWindow.__nakhlahGoogleAnalyticsEnabled ||
    typeof browserWindow.gtag !== "function"
  ) {
    return;
  }

  const pagePath = normalizePagePath(pathname);
  const referrer = sanitizeMonitoringUrl(document.referrer);

  browserWindow.gtag("event", "page_view", {
    page_location: `${browserWindow.location.origin}${pagePath}`,
    page_path: pagePath,
    ...(referrer ? { page_referrer: referrer } : {}),
  });
}

export function trackEvent(eventName, parameters = {}) {
  const browserWindow = getWindow();
  const safeParameters = sanitizeEventParameters(eventName, parameters);
  if (!browserWindow || !EVENT_VALIDATORS[eventName]) return;

  if (
    browserWindow.__nakhlahGoogleAnalyticsEnabled &&
    typeof browserWindow.gtag === "function"
  ) {
    browserWindow.gtag("event", eventName, safeParameters);
  }

}
