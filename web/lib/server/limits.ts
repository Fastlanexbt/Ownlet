import "server-only";
/**
 * Simple rate limits. With UPSTASH_REDIS_REST_URL/TOKEN set they are shared across instances;
 * without them each instance keeps its own counters (fine for a demo, stated in the README).
 */
const mem = new Map<string, { n: number; until: number }>();

async function upstash(cmd: (string | number)[]): Promise<unknown> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return undefined;
  const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
  if (!r.ok) return undefined;
  return ((await r.json()) as { result: unknown }).result;
}

/** Returns false once `key` has been used `max` times within `windowSec`. */
export async function allow(key: string, max: number, windowSec: number): Promise<boolean> {
  const k = `ownlet:rl:${key}`;
  const n = await upstash(["INCR", k]);
  if (typeof n === "number") {
    if (n === 1) await upstash(["EXPIRE", k, windowSec]);
    return n <= max;
  }
  const now = Date.now();
  const cur = mem.get(k);
  if (!cur || cur.until < now) { mem.set(k, { n: 1, until: now + windowSec * 1000 }); return true; }
  cur.n++;
  return cur.n <= max;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}
