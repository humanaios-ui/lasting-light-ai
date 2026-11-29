// Loaded only when VITE_SENTRY_DSN is set (see sentry.ts). A named import keeps the chunk small:
// replay, feedback and tracing code are left out of the build.
import { init } from "@sentry/react";

export { init };
