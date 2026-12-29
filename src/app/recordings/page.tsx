import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecordingsClient } from "./recordings-client";
import { mapPublishedAudioToRecordings } from "./recordings-data";
import {
  getCachedMarketingFeatureFlags,
  getCachedPublishedAudioTracks,
} from "@/lib/public-convex-server";
import { PUBLIC_CONVEX_QUERY_FAILED } from "@/lib/public-convex-status";
import { DEFAULT_MARKETING_FEATURE_FLAGS } from "@/lib/site-settings";

export const revalidate = 3600;

/**
 * Public `/recordings` route (INF-48).
 *
 * Renders when `marketingFeatureFlags.recordingsPage` is on; 404 otherwise.
 */
export async function generateMetadata(): Promise<Metadata> {
  let data = DEFAULT_MARKETING_FEATURE_FLAGS;
  try {
    data = await getCachedMarketingFeatureFlags();
  } catch {
    return { title: "Recordings" };
  }
  if (!data.recordingsPage) {
    return { title: "Recordings" };
  }
  return {
    title: "Recordings — Lula Lake Sound",
    description:
      "Selected projects tracked, mixed, and mastered at Lula Lake Sound on Lookout Mountain.",
    alternates: { canonical: "/recordings" },
    openGraph: {
      title: "Recordings — Lula Lake Sound",
      description:
        "Selected projects tracked, mixed, and mastered at Lula Lake Sound on Lookout Mountain.",
      type: "website",
      url: "/recordings",
      siteName: "Lula Lake Sound",
    },
  };
}

export default async function RecordingsPage() {
  const [marketing, rawAudio] = await Promise.all([
    getCachedMarketingFeatureFlags().catch(() => DEFAULT_MARKETING_FEATURE_FLAGS),
    getCachedPublishedAudioTracks(),
  ]);

  if (!marketing.recordingsPage) {
    notFound();
  }

  const recordings =
    rawAudio === PUBLIC_CONVEX_QUERY_FAILED
      ? []
      : mapPublishedAudioToRecordings(rawAudio);

  return (
    <RecordingsClient
      recordings={recordings}
      marketing={marketing}
      convexUnavailable={rawAudio === PUBLIC_CONVEX_QUERY_FAILED}
    />
  );
}
