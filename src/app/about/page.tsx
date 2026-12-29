import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AboutLayout } from "./about-layout";
import {
  getCachedMarketingFeatureFlags,
  getCachedPublishedAbout,
} from "@/lib/public-convex-server";
import {
  DEFAULT_MARKETING_FEATURE_FLAGS,
  isHomepagePricingSectionEnabled,
} from "@/lib/site-settings";

export const revalidate = 3600;

/**
 * Public `/about` route (INF-46).
 *
 * Renders when `marketingFeatureFlags.aboutPage` is on; returns 404 otherwise.
 * Content is sourced from the Convex `about` section.
 */
export async function generateMetadata(): Promise<Metadata> {
  try {
    const [data, flags] = await Promise.all([
      getCachedPublishedAbout(),
      getCachedMarketingFeatureFlags(),
    ]);
    if (!flags.aboutPage) {
      return { title: "About" };
    }
    const title =
      data.seoTitle && data.seoTitle.trim().length > 0
        ? data.seoTitle
        : `${data.heroTitle} — Lula Lake Sound`;
    const description =
      data.seoDescription && data.seoDescription.trim().length > 0
        ? data.seoDescription
        : (data.heroSubtitle ??
          "Learn about Lula Lake Sound — a creative recording and production studio on Lookout Mountain.");
    return {
      title,
      description,
      alternates: { canonical: "/about" },
      openGraph: {
        title,
        description,
        type: "website",
        url: "/about",
        siteName: "Lula Lake Sound",
      },
    };
  } catch {
    return { title: "About" };
  }
}

export default async function AboutPage() {
  const [aboutResult, flags] = await Promise.all([
    getCachedPublishedAbout().catch(() => null),
    getCachedMarketingFeatureFlags().catch(() => DEFAULT_MARKETING_FEATURE_FLAGS),
  ]);

  if (!flags.aboutPage) {
    notFound();
  }

  return (
    <AboutLayout
      data={aboutResult ?? undefined}
      showPricing={isHomepagePricingSectionEnabled(flags)}
      marketing={flags}
      convexUnavailable={aboutResult === null}
    />
  );
}
