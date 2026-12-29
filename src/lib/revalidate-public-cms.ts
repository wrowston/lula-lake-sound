/**
 * Best-effort on-demand ISR cache invalidation after an admin publishes CMS
 * changes to Convex. Public routes also revalidate on a fallback TTL, so
 * network errors here are non-fatal.
 */
export function triggerPublicCmsRevalidate(): void {
  if (typeof window === "undefined") return;
  void fetch("/api/admin/revalidate", {
    method: "POST",
    credentials: "same-origin",
  }).catch(() => {
    // Non-fatal: fallback ISR TTL will still pick up published changes.
  });
}
