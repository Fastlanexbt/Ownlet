// Gives an Ownlet passkey wallet 100 Circle testnet USDC to buy stock gifts with. Testnet only.
// The USDC comes from the sponsor's pool (scripts/fund-usdc.mjs swaps free testnet XLM into it).
import { Operation } from "@stellar/stellar-sdk";
import { FAUCET_USDC, UNIT, USDC } from "@/lib/config";
import { ChainError, addr, i128, usdcBalance } from "@/lib/chain";
import { isOwnletWallet } from "@/lib/server/approve";
import { allow, clientIp } from "@/lib/server/limits";
import { sponsorKey, submit } from "@/lib/server/submit";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: { account?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const account = String(b.account ?? "");
  if (!(await isOwnletWallet(account))) return fail("Only Ownlet passkey wallets can get test USDC.");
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
