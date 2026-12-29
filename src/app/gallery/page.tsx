import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GalleryClient } from "./gallery-client";
import {
  getCachedMarketingFeatureFlags,
  getCachedPublishedGalleryPhotos,
  getCachedPublishedVideos,
} from "@/lib/public-convex-server";
import { PUBLIC_CONVEX_QUERY_FAILED } from "@/lib/public-convex-status";
import {
  DEFAULT_MARKETING_FEATURE_FLAGS,
  isGalleryPageEnabled,
} from "@/lib/site-settings";

export const revalidate = 3600;

/**
 * Public `/gallery` route (INF-47). When `cmsSections.photos.isEnabled` is
 * off (published), this route returns 404 — same pattern as `/recordings`.
 */
export async function generateMetadata(): Promise<Metadata> {
  let data = DEFAULT_MARKETING_FEATURE_FLAGS;
  try {
    data = await getCachedMarketingFeatureFlags();
  } catch {
    return { title: "Gallery" };
  }
  if (!isGalleryPageEnabled(data)) {
    return { title: "Gallery" };
  }
  return {
    title: "Gallery — Lula Lake Sound",
    description:
      "Tour the rooms, gear, and grounds of Lula Lake Sound on Lookout Mountain — a curated photo gallery of the recording studio.",
    alternates: { canonical: "/gallery" },
    openGraph: {
      title: "Gallery — Lula Lake Sound",
      description:
        "Tour the rooms, gear, and grounds of Lula Lake Sound on Lookout Mountain — a curated photo gallery of the recording studio.",
      type: "website",
      url: "/gallery",
      siteName: "Lula Lake Sound",
    },
  };
}

export default async function GalleryPage() {
  const [photos, videos, marketing] = await Promise.all([
    getCachedPublishedGalleryPhotos(),
    getCachedPublishedVideos(),
    getCachedMarketingFeatureFlags().catch(() => DEFAULT_MARKETING_FEATURE_FLAGS),
  ]);

  if (!isGalleryPageEnabled(marketing)) {
    notFound();
  }

  return (
    <GalleryClient
      photos={photos === PUBLIC_CONVEX_QUERY_FAILED ? [] : photos}
      videos={videos === PUBLIC_CONVEX_QUERY_FAILED ? undefined : videos}
      marketing={marketing}
      convexUnavailable={
        photos === PUBLIC_CONVEX_QUERY_FAILED ||
        videos === PUBLIC_CONVEX_QUERY_FAILED
      }
    />
  );
}
