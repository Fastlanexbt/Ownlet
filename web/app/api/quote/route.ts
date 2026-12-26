// A price quote for one stock, signed by the issuer's quote key and valid for 3 minutes.
// The desk contract checks the signature, the stock, the price and the deadline on chain.
import { stockByTicker } from "@/lib/config";
import { allow, clientIp } from "@/lib/server/limits";
import { signQuote } from "@/lib/server/quote";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let b: { ticker?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const stock = stockByTicker(String(b.ticker ?? ""));
  if (!stock) return fail("That stock is not on sale.");
  if (!(await allow(`quote:${clientIp(req)}`, 120, 3600))) return fail("Too many price requests. Try again later.", 429);
  try {
    return json({ success: true, data: await signQuote(stock) });
  } catch (e) {
    return fail(String((e as Error).message ?? e), 503);
  }
}
