import { auth } from "@clerk/nextjs/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { PUBLIC_CMS_CACHE_TAG } from "@/lib/public-convex-server";

export async function POST() {
  if (process.env.ADMIN_ENABLED !== "true") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  revalidateTag(PUBLIC_CMS_CACHE_TAG);
  revalidatePath("/", "layout");

  return NextResponse.json({ revalidated: true });
}
