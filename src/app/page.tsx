import { HomepageShell } from "@/components/homepage-shell";
import { getCachedHomeData } from "@/lib/public-convex-server";

export const revalidate = 3600;

export default async function Home() {
  const {
    pricingFlags,
    gear,
    photos,
    faqCategories,
    marketingFeatureFlags,
    amenities,
  } = await getCachedHomeData();

  return (
    <HomepageShell
      pricingFlags={pricingFlags}
      marketingFeatureFlags={marketingFeatureFlags}
      gear={gear}
      photos={photos}
      faqCategories={faqCategories}
      amenities={amenities}
    />
  );
}
