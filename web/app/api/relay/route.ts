// Fee sponsor for passkey wallets. Speaks the Smart Account Kit relayer protocol:
// POST { func, auth } (base64 XDR) -> { success, data: { hash } }.
import { xdr } from "@stellar/stellar-sdk";
import { ChainError } from "@/lib/chain";
import { allow, clientIp } from "@/lib/server/limits";
import { Refused, checkAuth, checkHostFunction, checkPrepared } from "@/lib/server/relay";
import { invokeHostFunction, sponsorKey, submit } from "@/lib/server/submit";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let body: { func?: string; auth?: string[]; xdr?: string };
  try { body = await req.json(); } catch { return fail("Send JSON."); }
  if (body.xdr) return fail("Signed transactions are not relayed; send { func, auth }.");
  if (typeof body.func !== "string" || !Array.isArray(body.auth) || body.auth.length > 4) return fail("Send { func, auth }.");
  let func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[];
  try {
    func = xdr.HostFunction.fromXDR(body.func, "base64");
    auth = body.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64"));
  } catch { return fail("Could not read the transaction."); }
  let kind: string;
  try { kind = checkHostFunction(func); checkAuth(auth); }
  catch (e) { return fail((e as Error).message, e instanceof Refused ? 403 : 400); }

  const ip = clientIp(req);
  const perIp = kind === "create-wallet" ? 6 : 40;
  if (!(await allow(`relay:${kind === "create-wallet" ? "w" : "v"}:${ip}`, perIp, 3600))) return fail("Too many requests from this network. Try again in an hour.", 429);
  if (!(await allow("relay:global", 2000, 86400))) return fail("The sponsor's daily budget is used up. Try again tomorrow.", 429);

  const sponsor = sponsorKey();
  try {
    const r = await submit(sponsor, invokeHostFunction(func, auth), checkPrepared(sponsor.publicKey()));
    return json({ success: true, data: { hash: r.hash, status: "confirmed", ledger: r.ledger, fee: r.fee, kind } });
  } catch (e) {
    if (e instanceof Refused) return fail(e.message, 403);
    const msg = e instanceof ChainError ? e.message : String((e as Error).message ?? e);
    return json({ success: false, error: msg, code: e instanceof ChainError ? e.code : undefined }, 422);
  }
}
