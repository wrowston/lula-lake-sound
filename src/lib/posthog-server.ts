import "server-only";

import { unstable_cache } from "next/cache";
import { PostHog } from "posthog-node";
import { POSTHOG_EVENTS } from "@/lib/analytics-events";

let posthogClient: PostHog | null = null;

type PostHogQueryResponse = {
  readonly results?: readonly (readonly unknown[])[];
};

export type PostHogAnalyticsMetric = {
  readonly label: string;
  readonly value: number;
  readonly description: string;
};

export type PostHogAnalyticsSeriesPoint = {
  readonly date: string;
  readonly value: number;
};

export type PostHogAnalyticsSeries = {
  readonly label: string;
  readonly description: string;
  readonly data: readonly PostHogAnalyticsSeriesPoint[];
};

export type PostHogPathTrafficRow = {
  readonly path: string;
  readonly views: number;
};

export type PostHogAnalyticsState =
  | {
      readonly status: "ready";
      readonly metrics: readonly PostHogAnalyticsMetric[];
      readonly chartSeries: readonly PostHogAnalyticsSeries[];
      readonly pathTraffic: readonly PostHogPathTrafficRow[];
    }
  | {
      readonly status: "unconfigured";
      readonly missing: readonly string[];
    }
  | {
      readonly status: "error";
    };

const POSTHOG_QUERY_CACHE_SECONDS = 300;
const DEFAULT_POSTHOG_HOST = "https://us.posthog.com";
const LOOKBACK_DAYS = 30;
const PATH_TRAFFIC_TOP_N = 15;

export function getPostHogClient(): PostHog {
  if (!posthogClient) {
    posthogClient = new PostHog(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN!, {
      host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      flushAt: 1,
      flushInterval: 0,
    });
  }
  return posthogClient;
}

function firstEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

function normalizePostHogHost(host: string | undefined): string {
  if (!host) return DEFAULT_POSTHOG_HOST;

  try {
    const url = new URL(host);
    url.hostname = url.hostname
      .replace(/^us\.i\.posthog\.com$/, "us.posthog.com")
      .replace(/^eu\.i\.posthog\.com$/, "eu.posthog.com");
    url.pathname = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return DEFAULT_POSTHOG_HOST;
  }
}

function hogqlString(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

/**
 * Single HogQL query replacing 8 separate count + daily-series scans of
 * `events` (7d/30d site pageviews, home pageviews, and book-session clicks).
 */
function dailyOverviewQuery(days: number): string {
  const bookEvent = hogqlString(POSTHOG_EVENTS.PRICING_BOOK_SESSION_CLICK);
  return [
    "select",
    "  toDate(timestamp) as date,",
    "  countIf(event = '$pageview') as site_pv_30d,",
    "  countIf(event = '$pageview' and properties.$pathname = '/') as home_pv_30d,",
    `  countIf(event = ${bookEvent}) as book_30d,`,
    "  countIf(event = '$pageview' and timestamp >= now() - interval 7 day) as site_pv_7d,",
    "  countIf(event = '$pageview' and properties.$pathname = '/' and timestamp >= now() - interval 7 day) as home_pv_7d,",
    `  countIf(event = ${bookEvent} and timestamp >= now() - interval 7 day) as book_7d`,
    "from events",
    `where timestamp >= now() - interval ${days} day`,
    `  and event in ('$pageview', ${bookEvent})`,
    "group by date",
    "order by date asc",
  ].join("\n");
}

function topPageviewPathsQuery({
  days,
  limit,
}: {
  readonly days: number;
  readonly limit: number;
}): string {
  const pathExpr =
    "coalesce(nullIf(trim(toString(properties.$pathname)), ''), '(not set)')";
  return `select ${pathExpr} as path, count() as views from events where event = '$pageview' and timestamp >= now() - interval ${days} day group by ${pathExpr} order by views desc limit ${limit}`;
}

function numericValue(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function dateKey(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const key = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

function recentDateKeys(days: number): string[] {
  const today = new Date();
  const utcDate = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );

  return Array.from({ length: days + 1 }, (_, index) => {
    const date = new Date(utcDate);
    date.setUTCDate(date.getUTCDate() - (days - index));
    return date.toISOString().slice(0, 10);
  });
}

type PostHogHogQLQueryParams = {
  readonly host: string;
  readonly personalApiKey: string;
  readonly projectId: string;
  readonly query: string;
};

async function runPostHogHogQLQuery<T>(
  { host, personalApiKey, projectId, query }: PostHogHogQLQueryParams,
  parseResult: (response: PostHogQueryResponse) => T,
): Promise<T> {
  const response = await fetch(`${host}/api/projects/${projectId}/query/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${personalApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: {
        kind: "HogQLQuery",
        query,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`PostHog query failed: ${response.status}`);
  }

  return parseResult((await response.json()) as PostHogQueryResponse);
}

function parseDailyOverview(
  response: PostHogQueryResponse,
  days: number,
): {
  readonly metrics: readonly PostHogAnalyticsMetric[];
  readonly chartSeries: readonly PostHogAnalyticsSeries[];
} {
  const sitePvByDate = new Map<string, number>();
  const homePvByDate = new Map<string, number>();
  const bookByDate = new Map<string, number>();

  let sitePv30d = 0;
  let book30d = 0;
  let sitePv7d = 0;
  let homePv7d = 0;
  let book7d = 0;

  for (const row of response.results ?? []) {
    const key = dateKey(row[0]);
    const daySitePv = numericValue(row[1]);
    const dayHomePv = numericValue(row[2]);
    const dayBook = numericValue(row[3]);

    sitePv30d += daySitePv;
    book30d += dayBook;
    sitePv7d += numericValue(row[4]);
    homePv7d += numericValue(row[5]);
    book7d += numericValue(row[6]);

    if (key) {
      sitePvByDate.set(key, daySitePv);
      homePvByDate.set(key, dayHomePv);
      bookByDate.set(key, dayBook);
    }
  }

  const dates = recentDateKeys(days);
  const toSeries = (
    byDate: ReadonlyMap<string, number>,
  ): PostHogAnalyticsSeriesPoint[] =>
    dates.map((date) => ({ date, value: byDate.get(date) ?? 0 }));

  return {
    metrics: [
      { label: "Site pageviews", description: "Last 7 days", value: sitePv7d },
      { label: "Site pageviews", description: "Last 30 days", value: sitePv30d },
      { label: "Home pageviews", description: "Last 7 days", value: homePv7d },
      {
        label: "Pricing — Book session clicks",
        description: "Last 7 days",
        value: book7d,
      },
      {
        label: "Pricing — Book session clicks",
        description: "Last 30 days",
        value: book30d,
      },
    ],
    chartSeries: [
      {
        label: "Site pageviews",
        description: "Last 30 days",
        data: toSeries(sitePvByDate),
      },
      {
        label: "Home pageviews",
        description: "Last 30 days",
        data: toSeries(homePvByDate),
      },
      {
        label: "Pricing — Book session clicks",
        description: "Last 30 days",
        data: toSeries(bookByDate),
      },
    ],
  };
}

function pathTrafficResult(
  response: PostHogQueryResponse,
): PostHogPathTrafficRow[] {
  const rows: PostHogPathTrafficRow[] = [];

  for (const row of response.results ?? []) {
    const pathRaw = row[0];
    const viewsRaw = row[1];
    const path =
      typeof pathRaw === "string"
        ? pathRaw
        : pathRaw == null
          ? "(not set)"
          : String(pathRaw);
    rows.push({ path, views: numericValue(viewsRaw) });
  }

  return rows;
}

async function loadPostHogAdminAnalytics(): Promise<PostHogAnalyticsState> {
  const apiKey = firstEnv("POSTHOG_API_KEY");
  const projectId = firstEnv("POSTHOG_PROJECT_ID");
  const host = normalizePostHogHost(firstEnv("POSTHOG_HOST"));
  const missing = [
    apiKey ? null : "POSTHOG_API_KEY",
    projectId ? null : "POSTHOG_PROJECT_ID",
  ].filter((name): name is string => Boolean(name));

  if (missing.length > 0 || !apiKey || !projectId) {
    return { status: "unconfigured", missing };
  }

  try {
    const [overview, pathTraffic] = await Promise.all([
      runPostHogHogQLQuery(
        {
          host,
          personalApiKey: apiKey,
          projectId,
          query: dailyOverviewQuery(LOOKBACK_DAYS),
        },
        (resp) => parseDailyOverview(resp, LOOKBACK_DAYS),
      ),
      runPostHogHogQLQuery(
        {
          host,
          personalApiKey: apiKey,
          projectId,
          query: topPageviewPathsQuery({
            days: LOOKBACK_DAYS,
            limit: PATH_TRAFFIC_TOP_N,
          }),
        },
        pathTrafficResult,
      ),
    ]);

    return {
      status: "ready",
      metrics: overview.metrics,
      chartSeries: overview.chartSeries,
      pathTraffic,
    };
  } catch (error) {
    console.warn(
      "PostHog admin analytics query failed.",
      error instanceof Error ? error.message : error,
    );
    return { status: "error" };
  }
}

export const getPostHogAdminAnalytics = unstable_cache(
  loadPostHogAdminAnalytics,
  ["posthog-admin-analytics"],
  { revalidate: POSTHOG_QUERY_CACHE_SECONDS },
);
