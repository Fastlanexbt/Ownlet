// Demo issuer approval (stands in for a KYC provider): registers a passkey wallet with the stock's
// identity registry and the country of residence the user declares. Works for Ownlet passkey
// wallets and for ordinary Stellar accounts that exist on testnet.
import { COUNTRIES } from "@/lib/config";
import { ChainError } from "@/lib/chain";
import { Keypair, StrKey, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "@/lib/config";
import { approve, isOwnletWallet } from "@/lib/server/approve";
import { accountInfo } from "@/lib/server/horizon";
import { allow, clientIp } from "@/lib/server/limits";
import { fail, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let b: { account?: string; country?: number; proof?: string };
  try { b = await req.json(); } catch { return fail("Send JSON."); }
  const account = String(b.account ?? "");
  const country = Number(b.country);
  if (!COUNTRIES.some((c) => c.code === country)) return fail("Pick a country from the list.");
  const classic = StrKey.isValidEd25519PublicKey(account);
  if (classic ? !(await accountInfo(account).then((a) => a.exists).catch(() => false)) : !(await isOwnletWallet(account)))
    return fail(classic ? "Activate this account on testnet first." : "Only Ownlet passkey wallets and Stellar accounts can be verified here.");
  if (classic) {
    const why = checkProof(String(b.proof ?? ""), account, country);
    if (why) return fail(why, 403);
  }
  if (!(await allow(`approve:${clientIp(req)}`, 8, 3600))) return fail("Too many verifications from this network. Try again in an hour.", 429);
  try {
    return json({ success: true, data: await approve(account, country) });
  } catch (e) {
    return fail(e instanceof ChainError ? e.message : "Verification failed. Try again.", 422);
  }
}

/**
 * A Stellar account proves it is the one being verified: a transaction from that account, signed by
 * its key, with one manageData "ownlet verify" = "country <code>", valid for at most 10 minutes.
 * It is never submitted. Returns why the proof fails, or undefined if it holds.
 */
function checkProof(xdrB64: string, account: string, country: number): string | undefined {
  let tx: Transaction;
  try { tx = TransactionBuilder.fromXDR(xdrB64, NETWORK.passphrase) as Transaction; } catch { return "Sign the proof with your wallet first."; }
  if (!(tx instanceof Transaction) || tx.source !== account || tx.operations.length !== 1) return "That proof is not from this wallet.";
  const op = tx.operations[0];
  if (op.type !== "manageData" || op.name !== "ownlet verify" || !op.value || Buffer.from(op.value).toString() !== `country ${country}`) return "That proof is for something else.";
  const now = Math.floor(Date.now() / 1000);
  const max = Number(tx.timeBounds?.maxTime ?? 0), min = Number(tx.timeBounds?.minTime ?? 0);
  if (!max || max < now || max > now + 600 || min > now + 5) return "That proof has expired. Try again.";
  const kp = Keypair.fromPublicKey(account);
  const hash = tx.hash();
  const bytesOf = (v: unknown): Buffer => {
    const x = v as { toBytes?: () => Uint8Array } | (() => unknown) | Uint8Array;
    if (typeof x === "function") return bytesOf(x());
    if (x && typeof (x as { toBytes?: unknown }).toBytes === "function") return Buffer.from((x as { toBytes: () => Uint8Array }).toBytes());
    return Buffer.from(x as Uint8Array);
  };
  if (!tx.signatures.some((s) => { try { return kp.verify(hash, bytesOf((s as unknown as { signature: unknown }).signature)); } catch { return false; } })) return "That proof isn't signed by this wallet.";
  return undefined;
}
