// Optional Sentry error reports for the site.
// Off unless VITE_SENTRY_DSN is set at build time (a GitHub secret for the deploy workflow).
// The SDK loads as its own small chunk only when the DSN is set, so a build without it ships nothing extra.
// Sends errors only: no session replay, no performance tracing, no user data (sendDefaultPii: false).

export function sentryOptions(dsn: string | undefined, release: string | undefined) {
  const value = (dsn ?? "").trim();
  if (!value) return null;
  return {
    dsn: value,
    environment: import.meta.env.MODE,
    release: release || undefined,
    sendDefaultPii: false,
    // Errors only: drop the default BrowserSession integration, which would report every visit as a session.
    integrations: (defaults: { name: string }[]) => defaults.filter((integration) => integration.name !== "BrowserSession"),
    // No tracesSampleRate and no tracing or replay integrations: tracing stays fully off.
  };
}

export function startSentry(): void {
  const options = sentryOptions(import.meta.env.VITE_SENTRY_DSN, import.meta.env.VITE_SENTRY_RELEASE);
  if (!options) return;
  void import("./sentry-init")
    .then(({ init }) => init(options))
    .catch(() => {
      // Reporting must never break the page.
    });
}
