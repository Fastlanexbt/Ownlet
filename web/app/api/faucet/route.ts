// Gives a verified passkey wallet 5 test shares so it can send gifts. Testnet only, no value.
import { Operation } from "@stellar/stellar-sdk";
import { C, FAUCET_SHARES, UNIT } from "@/lib/config";
import { ChainError, addr, i128, isApproved, shareBalance } from "@/lib/chain";
import { isOwnletWallet } from "@/lib/server/approve";
import { allow, clientIp } from "@/lib/server/limits";
import { issuerKey, submit } from "@/lib/server/submit";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: { account?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const account = String(b.account ?? "");
  if (!(await isOwnletWallet(account))) return fail("Only Ownlet passkey wallets can get test shares.");
  if (!(await isApproved(account))) return fail("Verify the wallet first.");
  const amount = FAUCET_SHARES * UNIT;
  if ((await shareBalance(account)) >= amount) return fail("This wallet already has test shares.");
  if (!(await allow(`faucet:${clientIp(req)}`, 6, 3600)) || !(await allow(`faucet:${account}`, 3, 86400))) return fail("Test share limit reached. Try again later.", 429);
  const issuer = issuerKey();
  try {
    const r = await submit(issuer, Operation.invokeContractFunction({
      contract: C.token, function: "transfer", args: [addr(issuer.publicKey()), addr(account), i128(amount)],
    }));
    return json({ success: true, data: { hash: r.hash, amount } });
  } catch (e) {
    return fail(e instanceof ChainError ? e.message : "Could not send test shares.", 422);
  }
}
