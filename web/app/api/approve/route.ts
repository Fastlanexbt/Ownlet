// Demo issuer approval (stands in for a KYC provider): registers a passkey wallet with the stock's
// identity registry and the country of residence the user declares.
import { COUNTRIES } from "@/lib/config";
import { ChainError } from "@/lib/chain";
import { approve, isOwnletWallet } from "@/lib/server/approve";
import { allow, clientIp } from "@/lib/server/limits";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: { account?: string; country?: number };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const account = String(b.account ?? "");
  const country = Number(b.country);
  if (!COUNTRIES.some((c) => c.code === country)) return fail("Pick a country from the list.");
  if (!(await isOwnletWallet(account))) return fail("Only Ownlet passkey wallets can be verified here.");
  if (!(await allow(`approve:${clientIp(req)}`, 8, 3600))) return fail("Too many verifications from this network. Try again in an hour.", 429);
  try {
    return json({ success: true, data: await approve(account, country) });
  } catch (e) {
    return fail(e instanceof ChainError ? e.message : "Verification failed. Try again.", 422);
  }
}
