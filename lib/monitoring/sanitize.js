const STATIC_LESSON_ROUTES = new Set([
  "badge-unlocked",
  "completed",
  "daily-mission",
  "leaving",
  "loading",
  "streak-straight",
  "streak-update",
]);

export function normalizePagePath(pathname = "/") {
  const path = String(pathname).split(/[?#]/, 1)[0] || "/";
  const segments = path.split("/");

  if (
    segments[1] === "lesson" &&
    segments[2] &&
    !STATIC_LESSON_ROUTES.has(segments[2])
  ) {
    segments[2] = "[lesson]";
  }

  return (
    segments
      .map((segment) => {
        if (
          segment.includes("%") ||
          segment.length > 80 ||
          /^\d{5,}$/.test(segment) ||
          /^[\da-f]{16,}$/i.test(segment) ||
          /^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i.test(segment)
        ) {
          return "[id]";
        }

        return segment;
      })
      .join("/") || "/"
  );
}

export function sanitizeMonitoringUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return undefined;

  try {
    const placeholderOrigin = "https://nakhlah.invalid";
    const parsedUrl = new URL(rawUrl, placeholderOrigin);
    const path = normalizePagePath(parsedUrl.pathname);

    return parsedUrl.origin === placeholderOrigin
      ? path
      : `${parsedUrl.origin}${path}`;
  } catch {
    return undefined;
  }
}
