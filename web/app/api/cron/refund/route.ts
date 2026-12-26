// Returns every expired, unclaimed gift and group gift to its sender. Anyone may trigger a refund on chain; this
// job just makes sure it happens. Runs on a Vercel cron; needs CRON_SECRET.
import { C } from "@/lib/config";
import { getDrop, getGift, giftCount, u32, view } from "@/lib/chain";
import { Operation } from "@stellar/stellar-sdk";
import { env, sponsorKey, submit } from "@/lib/server/submit";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = env("CRON_SECRET");
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return fail("Unauthorized", 401);
  const now = Math.floor(Date.now() / 1000);
  const n = await giftCount();
  const refunded: { id: number; hash: string }[] = [];
  const errors: { id: number; error: string }[] = [];
  const started = Date.now();
  for (let id = 0; id < n && Date.now() - started < 45_000; id++) {
    const g = await getGift(id).catch(() => null);
    if (!g || g.status !== "Open" || g.expiresAt > now) continue;
    try {
      const r = await submit(sponsorKey(), Operation.invokeContractFunction({ contract: C.vault, function: "refund", args: [u32(id)] }));
      refunded.push({ id, hash: r.hash });
    } catch (e) { errors.push({ id, error: String((e as Error).message).slice(0, 160) }); }
  }
  const dn = Number(await view(C.drops, "count").catch(() => 0));
  for (let id = 0; id < dn && Date.now() - started < 50_000; id++) {
    const d = await getDrop(id).catch(() => null);
    if (!d || d.status !== "Open" || d.expiresAt > now) continue;
    try {
      const r = await submit(sponsorKey(), Operation.invokeContractFunction({ contract: C.drops, function: "refund", args: [u32(id)] }));
      refunded.push({ id: -1 - id, hash: r.hash });
    } catch (e) { errors.push({ id: -1 - id, error: String((e as Error).message).slice(0, 160) }); }
  }
  return json({ success: true, data: { scanned: n, scannedGroups: dn, refunded, errors } });
}
