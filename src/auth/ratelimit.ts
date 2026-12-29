/** Small in-memory limiter for sign-in attempts: per key, `limit` hits per `windowMs`. Per process, which is fine for one node. */
const hits = new Map<string, { n: number; resetAt: number }>();

export function rateLimited(key: string, limit = 10, windowMs = 15 * 60_000): boolean {
  const now = Date.now();
  const cur = hits.get(key);
  if (!cur || cur.resetAt < now) { hits.set(key, { n: 1, resetAt: now + windowMs }); if (hits.size > 5000) sweep(now); return false; }
  cur.n += 1;
  return cur.n > limit;
}

export function clearLimit(key: string) { hits.delete(key); }

function sweep(now: number) { for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k); }
