import "server-only";

import { ConvexHttpClient } from "convex/browser";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { PUBLIC_CONVEX_QUERY_FAILED } from "@/lib/public-convex-status";

export const PUBLIC_CMS_CACHE_TAG = "public-cms";
export const PUBLIC_CMS_REVALIDATE_SECONDS = 3600;

let sharedHttpClient: ConvexHttpClient | null = null;

function getPublicConvexHttpClient(): ConvexHttpClient {
  if (!sharedHttpClient) {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) {
      throw new Error("Environment variable NEXT_PUBLIC_CONVEX_URL is not set.");
    }
    // Intentionally do NOT set `cache: "no-store"` (unlike `convex/nextjs`'s
    // `preloadQuery`), so Next.js can statically prerender public marketing
    // routes and cache them via ISR + on-demand `revalidateTag`.
    sharedHttpClient = new ConvexHttpClient(url, { logger: false });
  }
  return sharedHttpClient;
}

function cachedConvexQuery<Query extends FunctionReference<"query">>(
  cacheKey: string,
  query: Query,
  args: FunctionArgs<Query>,
): () => Promise<FunctionReturnType<Query>> {
  return unstable_cache(
    async () => {
      const client = getPublicConvexHttpClient();
      return await client.query(query, args);
    },
    ["public-convex", cacheKey],
    {
      revalidate: PUBLIC_CMS_REVALIDATE_SECONDS,
      tags: [PUBLIC_CMS_CACHE_TAG],
    },
  );
}

const loadPublishedPricingFlags = cachedConvexQuery(
  "getPublishedPricingFlags",
  api.public.getPublishedPricingFlags,
  {},
);
const loadPublishedGear = cachedConvexQuery(
  "getPublishedGear",
  api.public.getPublishedGear,
  {},
);
const loadPublishedCarouselPhotos = cachedConvexQuery(
  "getPublishedCarouselPhotos",
  api.public.getPublishedCarouselPhotos,
  {},
);
const loadPublishedFaq = cachedConvexQuery(
  "getPublishedFaq",
  api.public.getPublishedFaq,
  {},
);
const loadPublishedMarketingFeatureFlags = cachedConvexQuery(
  "getPublishedMarketingFeatureFlags",
  api.public.getPublishedMarketingFeatureFlags,
  {},
);
const loadPublishedAmenitiesNearby = cachedConvexQuery(
  "getPublishedAmenitiesNearby",
  api.public.getPublishedAmenitiesNearby,
  {},
);
const loadPublishedGalleryPhotos = cachedConvexQuery(
  "getPublishedGalleryPhotos",
  api.public.getPublishedGalleryPhotos,
  {},
);
const loadPublishedVideos = cachedConvexQuery(
  "getPublishedVideos",
  api.public.getPublishedVideos,
  {},
);
const loadPublishedAudioTracks = cachedConvexQuery(
  "getPublishedAudioTracks",
  api.public.getPublishedAudioTracks,
  {},
);
const loadPublishedAbout = cachedConvexQuery(
  "getPublishedAbout",
  api.public.getPublishedAbout,
  {},
);

async function settlePublicQuery<T>(
  loader: () => Promise<T>,
): Promise<T | typeof PUBLIC_CONVEX_QUERY_FAILED> {
  try {
    return await loader();
  } catch (error) {
    console.warn(
      "Public Convex query failed:",
      error instanceof Error ? error.message : error,
    );
    return PUBLIC_CONVEX_QUERY_FAILED;
  }
}

export const getCachedMarketingFeatureFlags = cache(() =>
  loadPublishedMarketingFeatureFlags(),
);

export const getCachedPublishedAbout = cache(() => loadPublishedAbout());

export const getCachedPublishedGalleryPhotos = cache(() =>
  settlePublicQuery(loadPublishedGalleryPhotos),
);

export const getCachedPublishedVideos = cache(() =>
  settlePublicQuery(loadPublishedVideos),
);

export const getCachedPublishedAudioTracks = cache(() =>
  settlePublicQuery(loadPublishedAudioTracks),
);

export const getCachedHomeData = cache(async () => {
  const [pricingFlags, gear, photos, faq, marketingFeatureFlags, amenities] =
    await Promise.all([
      settlePublicQuery(loadPublishedPricingFlags),
      settlePublicQuery(loadPublishedGear),
      settlePublicQuery(loadPublishedCarouselPhotos),
      settlePublicQuery(loadPublishedFaq),
      settlePublicQuery(loadPublishedMarketingFeatureFlags),
      settlePublicQuery(loadPublishedAmenitiesNearby),
    ]);

  return {
    pricingFlags,
    gear,
    photos,
    faqCategories:
      faq === PUBLIC_CONVEX_QUERY_FAILED ? PUBLIC_CONVEX_QUERY_FAILED : faq.categories,
    marketingFeatureFlags,
    amenities,
  };
});
