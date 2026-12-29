import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";
import {
  applyRouteToSentryScope,
  createSentryInitialScopeUpdater,
  getClientSentryDsn,
  getSentryEnvironment,
  getSentryRelease,
  getTracesSampleRate,
  isSentryEnabled,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
} from "@/lib/sentry";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;

if (posthogKey) {
  posthog.init(posthogKey, {
    api_host: "/ingest",
    ui_host: "https://us.posthog.com",
    defaults: "2026-01-30",
    // Sentry owns exception tracking and Vercel Speed Insights owns Web Vitals.
    // Disabling session replay, surveys, heatmaps, dead-clicks, and scroll-depth
    // pageleave tracking removes ~150 KB of 3P scripts and 229/229 synchronous
    // scroll style-recalcs while keeping `$pageview` and custom events intact.
    capture_exceptions: false,
    capture_performance: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_pageleave: false,
    disable_surveys: true,
    disable_session_recording: true,
    debug: process.env.NODE_ENV === "development",
  });
}

const dsn = getClientSentryDsn();

if (dsn && isSentryEnabled()) {
  Sentry.init({
    dsn,
    environment: getSentryEnvironment(),
    release: getSentryRelease(),
    sendDefaultPii: false,
    tracesSampleRate: getTracesSampleRate(),
    initialScope: createSentryInitialScopeUpdater(),
    beforeSend: scrubSentryEvent,
    beforeSendTransaction: scrubSentryEvent,
    beforeBreadcrumb: scrubSentryBreadcrumb,
  });
}

export function onRouterTransitionStart(
  href: string,
  navigationType: string,
) {
  try {
    const path =
      typeof window !== "undefined"
        ? new URL(href, window.location.origin).pathname
        : undefined;
    applyRouteToSentryScope(Sentry.getCurrentScope(), path);
  } catch {
    applyRouteToSentryScope(
      Sentry.getCurrentScope(),
      typeof window !== "undefined" ? window.location.pathname : undefined,
    );
  }
  Sentry.captureRouterTransitionStart(href, navigationType);
}
