/**
 * Shared sentinel for public Convex query transport/fetch failures.
 * Uses a string literal (rather than a Symbol) so Server Components can safely
 * serialize failure states across the React Server Component boundary, and
 * lives in a zero-dependency module so public pages don't pull `convex/react`
 * or `@sentry/nextjs` into the client bundle.
 */
export const PUBLIC_CONVEX_QUERY_FAILED =
  "__LULA_LAKE_SOUND_PUBLIC_CONVEX_QUERY_FAILED__" as const;

export type PublicConvexQueryResult<T> =
  | T
  | undefined
  | typeof PUBLIC_CONVEX_QUERY_FAILED;
