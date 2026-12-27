import type { Db } from "./db.ts";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface FetchOptions {
  headers?: Record<string, string>;
  attempts?: number;
  /** Minimum gap between two requests to the same source, in milliseconds. */
  gapMs?: number;
}

const nextSlot = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Remembers how much of a provider's allowance is left, from whichever header it uses. */
function recordQuota(db: Db, source: string, h: Headers): void {
  const num = (k: string) => (h.get(k) != null && h.get(k) !== "" ? Number(h.get(k)) : null);
  const limit = num("x-ratelimit-requests-limit");
  const left = num("x-ratelimit-requests-remaining") ?? num("x-requests-remaining") ?? num("x-requests-available-minute");
  if (left != null && Number.isFinite(left)) {
    db.prepare("UPDATE sources SET quota_remaining = ?, quota_limit = COALESCE(?, quota_limit) WHERE id = ?").run(left, limit, source);
  }
}

/** Spaced-out GET with retries. Client errors other than 429 are final: asking again won't help. */
export async function fetchText(db: Db, source: string, url: string, opts: FetchOptions = {}): Promise<string> {
  const attempts = opts.attempts ?? 4;
  const gap = opts.gapMs ?? 150;
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    const at = Math.max(Date.now(), nextSlot.get(source) ?? 0);
    nextSlot.set(source, at + gap);
    await sleep(Math.max(0, at - Date.now()));
    db.prepare("UPDATE sources SET requests = requests + 1 WHERE id = ?").run(source);
    try {
      const res = await fetch(url, { headers: { "User-Agent": "Formbook/1.0 (football analytics)", ...opts.headers }, signal: AbortSignal.timeout(30_000) });
      recordQuota(db, source, res.headers);
      if (res.ok) return new TextDecoder(/\.csv$/.test(url) ? undefined : "utf-8").decode(await res.arrayBuffer());
      // The query string can hold an API key, so it never reaches a log.
      last = new HttpError(res.status, `HTTP ${res.status} from ${url.split("?")[0]}`);
      if (res.status < 500 && res.status !== 429) break;
      // Told to slow down: hold back every request to this provider, for as long as it asks and longer each time.
      if (res.status === 429) nextSlot.set(source, Date.now() + Math.min(60, Math.max(Number(res.headers.get("retry-after")) || 0, 2 * 2 ** i)) * 1000);
    } catch (err) {
      last = new Error(`${err instanceof Error ? err.message : "request failed"} (${url.split("?")[0]})`);
    }
    db.prepare("UPDATE sources SET failed_requests = failed_requests + 1 WHERE id = ?").run(source);
    if (i < attempts - 1) await sleep(600 * 2 ** i);
  }
  throw last;
}

/** Runs tasks with a fixed number in flight. A failing task doesn't stop the others. */
export async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    for (let it = queue.shift(); it !== undefined; it = queue.shift()) await fn(it);
  }));
}
