// Pays the network fee for a transaction an ordinary Stellar wallet has signed, by wrapping it in a
// fee-bump transaction. See lib/server/sponsor.ts for exactly what it will pay for.
import { ChainError } from "@/lib/chain";
import { allow, clientIp } from "@/lib/server/limits";
import { Refused } from "@/lib/server/relay";
import { sponsorSigned } from "@/lib/server/sponsor";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: { xdr?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  if (typeof b.xdr !== "string" || b.xdr.length > 20_000) return fail("Send { xdr } with your signed transaction.");
  if (!(await allow(`sponsor:${clientIp(req)}`, 40, 3600))) return fail("Too many requests from this network. Try again in an hour.", 429);
  if (!(await allow("relay:global", 2000, 86400))) return fail("The sponsor's daily budget is used up. Try again tomorrow.", 429);
  try {
    return json({ success: true, data: await sponsorSigned(b.xdr) });
  } catch (e) {
    if (e instanceof Refused) return fail(e.message, 403);
    const msg = e instanceof ChainError ? e.message : String((e as Error).message ?? e);
    return json({ success: false, error: msg, code: e instanceof ChainError ? e.code : undefined }, 422);
  }
}
