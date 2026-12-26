// Gives an Ownlet passkey wallet or a Stellar account 100 Circle testnet USDC to buy stock gifts with.
// Testnet only.
// The USDC comes from the sponsor's pool (scripts/fund-usdc.mjs swaps free testnet XLM into it).
import { Operation } from "@stellar/stellar-sdk";
import { FAUCET_USDC, UNIT, USDC } from "@/lib/config";
import { ChainError, addr, i128, usdcBalance } from "@/lib/chain";
import { StrKey } from "@stellar/stellar-sdk";
import { isOwnletWallet } from "@/lib/server/approve";
import { accountInfo } from "@/lib/server/horizon";
import { allow, clientIp } from "@/lib/server/limits";
import { sponsorKey, submit } from "@/lib/server/submit";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: { account?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const account = String(b.account ?? "");
  if (StrKey.isValidEd25519PublicKey(account)) {
    const a = await accountInfo(account).catch(() => ({ exists: false, usdcTrust: false }));
    if (!a.exists) return fail("Activate this account on testnet first.");
    if (!a.usdcTrust) return fail("Add USDC to this wallet first.");
  } else if (!(await isOwnletWallet(account))) return fail("Only Ownlet passkey wallets and Stellar accounts can get test USDC.");
  const amount = FAUCET_USDC * UNIT;
  if ((await usdcBalance(account)) >= amount / 2n) return fail("This wallet already has test USDC.");
  if (!(await allow(`faucet:${clientIp(req)}`, 6, 3600)) || !(await allow(`faucet:${account}`, 3, 86400))) return fail("Test USDC limit reached. Try again later.", 429);
  const sponsor = sponsorKey();
  try {
    const r = await submit(sponsor, Operation.invokeContractFunction({
      contract: USDC.contract, function: "transfer", args: [addr(sponsor.publicKey()), addr(account), i128(amount)],
    }));
    return json({ success: true, data: { hash: r.hash, amount } });
  } catch (e) {
    return fail(e instanceof ChainError ? e.message : "Could not send test USDC.", 422);
  }
}
