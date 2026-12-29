import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";
import { PREVIEW_CACHE_CONTROL } from "./src/lib/preview-cache-headers";

// Node can install a broken `globalThis.localStorage` when `--localstorage-file` is set
// without a valid path (often via NODE_OPTIONS). Next.js dev UI checks for `localStorage`
// and then calls `getItem`, which throws. Strip it in development only.
if (process.env.NODE_ENV === "development") {
  const g = globalThis as unknown as { localStorage?: unknown };
  const ls = g.localStorage;
  if (ls != null && typeof (ls as Storage).getItem !== "function") {
    Reflect.deleteProperty(g, "localStorage");
  }
}

const sentryPublicDsn =
  process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN || "";
const sentryEnvironment =
  process.env.SENTRY_ENVIRONMENT ??
  process.env.VERCEL_ENV ??
  process.env.NODE_ENV ??
  "development";
const sentryRelease =
  process.env.SENTRY_RELEASE ??
  process.env.VERCEL_GIT_COMMIT_SHA ??
  process.env.VERCEL_DEPLOYMENT_ID ??
  "";
/** Mirrors SENTRY_ENABLED so client bundles (instrumentation-client) can read the override. */
const sentryEnabledPublic = process.env.SENTRY_ENABLED ?? "";
const hasSentryBuildUploadConfig = Boolean(
  process.env.SENTRY_AUTH_TOKEN &&
    process.env.SENTRY_ORG &&
    process.env.SENTRY_PROJECT
);

const previewCacheHeaders = [
  { key: "Cache-Control", value: PREVIEW_CACHE_CONTROL },
  /** Vercel: override any default CDN caching for this path (defense in depth). */
  { key: "CDN-Cache-Control", value: PREVIEW_CACHE_CONTROL },
  { key: "Vercel-CDN-Cache-Control", value: PREVIEW_CACHE_CONTROL },
] as const;

const staticMediaCacheHeaders = [
  { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" },
] as const;

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/array/:path*",
        destination: "https://us-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: "/preview",
        headers: [...previewCacheHeaders],
      },
      {
        source: "/preview/:path*",
        headers: [...previewCacheHeaders],
      },
      {
        source: "/Textures/:path*",
        headers: [...staticMediaCacheHeaders],
      },
      {
        source: "/Chladni/:path*",
        headers: [...staticMediaCacheHeaders],
      },
      {
        source: "/Textured%20Backgrounds/:path*",
        headers: [...staticMediaCacheHeaders],
      },
      {
        source: "/Logos/:path*",
        headers: [...staticMediaCacheHeaders],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_SENTRY_DSN: sentryPublicDsn,
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: sentryEnvironment,
    NEXT_PUBLIC_SENTRY_RELEASE: sentryRelease,
    NEXT_PUBLIC_SENTRY_ENABLED: sentryEnabledPublic,
    NEXT_PUBLIC_VERCEL_ENV: process.env.VERCEL_ENV ?? "",
    NEXT_PUBLIC_VERCEL_URL: process.env.VERCEL_URL ?? "",
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "",
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "g3ik3pexma.ufs.sh",
        port: "",
        pathname: "/f/**",
      },
      /** Convex file storage (`ctx.storage.getUrl`) — required for `next/image` optimization. */
      {
        protocol: "https",
        hostname: "*.convex.cloud",
        pathname: "/api/storage/**",
      },
      {
        protocol: "https",
        hostname: "*.convex.site",
        pathname: "/api/storage/**",
      },
    ],
    // Cache optimized images for 31 days to reduce transformations and cache writes
    minimumCacheTTL: 2678400, // 31 days in seconds
    // WebP encodes ~3-10x faster than AVIF on cold cache misses for high-res
    // studio photography and avoids libaom CPU saturation / 500 timeouts.
    formats: ["image/webp"],
    // Limit device sizes to common breakpoints only
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    // Limit image sizes to reduce transformation variants
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    // Use lower quality to reduce file size and cache operations
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
  },
};

export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  telemetry: false,
  ...(hasSentryBuildUploadConfig
    ? {
        authToken: process.env.SENTRY_AUTH_TOKEN,
        org: process.env.SENTRY_ORG as string,
        project: process.env.SENTRY_PROJECT as string,
        release: sentryRelease ? { name: sentryRelease } : undefined,
        widenClientFileUpload: true,
      }
    : {
        sourcemaps: {
          disable: true,
        },
      }),
});
