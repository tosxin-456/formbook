import type { FplBootstrap, FplElementSummary, FplFixture } from "./types";

const FPL_BASE = "https://fantasy.premierleague.com/api";
const REVALIDATE_MS = 60 * 30 * 1000;

// The bootstrap-static payload (~2-3MB) exceeds Next's built-in fetch data
// cache item limit, so requests are memoized here instead — a plain
// in-process TTL cache, good enough for a single server instance.
const memoryCache = new Map<string, { data: unknown; expiresAt: number }>();

async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Formbook prediction engine)" },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`FPL request failed: ${url} (${res.status})`);
      return res;
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 300 * (i + 1)));
    }
  }
  throw lastError;
}

async function getJson<T>(url: string): Promise<T> {
  const cached = memoryCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as T;
  }

  const res = await fetchWithRetry(url);
  const data = (await res.json()) as T;
  memoryCache.set(url, { data, expiresAt: Date.now() + REVALIDATE_MS });
  return data;
}

export function getBootstrap(): Promise<FplBootstrap> {
  return getJson<FplBootstrap>(`${FPL_BASE}/bootstrap-static/`);
}

export function getFixtures(): Promise<FplFixture[]> {
  return getJson<FplFixture[]>(`${FPL_BASE}/fixtures/`);
}

export function getElementSummary(elementId: number): Promise<FplElementSummary> {
  return getJson<FplElementSummary>(`${FPL_BASE}/element-summary/${elementId}/`);
}
