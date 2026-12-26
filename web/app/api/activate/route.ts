// Testnet only: creates a new Stellar account with friendbot's free test XLM, so a wallet that has
// never been used on testnet can add USDC and pay. Friendbot does not exist on mainnet.
import { StrKey } from "@stellar/stellar-sdk";
import { accountInfo } from "@/lib/server/horizon";
import { allow, clientIp } from "@/lib/server/limits";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let b: { account?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const account = String(b.account ?? "");
  if (!StrKey.isValidEd25519PublicKey(account)) return fail("That isn't a Stellar account address.");
  if ((await accountInfo(account)).exists) return json({ success: true, data: { already: true } });
  if (!(await allow(`activate:${clientIp(req)}`, 5, 3600))) return fail("Too many new accounts from this network. Try again later.", 429);
  const r = await fetch(`https://friendbot.stellar.org/?addr=${account}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) return fail("Friendbot could not fund this account right now. Try again in a minute.", 502);
  return json({ success: true, data: { funded: true } });
}
