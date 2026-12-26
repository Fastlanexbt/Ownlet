import "server-only";
import { Address, Asset, FeeBumpTransaction, StrKey, Transaction, TransactionBuilder, rpc as R } from "@stellar/stellar-sdk";
import { C, NETWORK, USDC, stockOf } from "../config";
import { rpc } from "../chain";
import { Refused } from "./relay";
import { MAX_FEE, sponsorKey } from "./submit";

/**
 * Fee sponsorship for ordinary Stellar wallets (Freighter, xBull, LOBSTR, Albedo, ...).
 * The wallet signs its own transaction, as its own source account; Ownlet wraps it in a fee-bump
 * transaction and pays the fee. The sponsor signs only the fee-bump envelope, never an operation or
 * an approval, so it cannot be made to move its own funds. Only these transactions are sponsored:
 *  - adding a USDC trustline (one changeTrust for Circle's USDC)
 *  - buying at the desk (buy_gift, buy_send, buy_drop) with the wallet itself as buyer
 *  - claiming a gift or a group-gift share into the wallet itself; cancelling, closing or refunding
 *  - sending a listed stock the wallet holds
 */
const USDC_ASSET = new Asset(USDC.asset.split(":")[0], USDC.asset.split(":")[1]);

export function checkInner(tx: Transaction): string {
  const src = tx.source;
  if (!StrKey.isValidEd25519PublicKey(src)) throw new Refused("Only an ordinary Stellar account can be sponsored here.");
  if (tx.operations.length !== 1) throw new Refused("One action per transaction.");
  if (!tx.signatures.length) throw new Refused("Sign the transaction with your wallet first.");
  if (BigInt(tx.fee) > MAX_FEE) throw new Refused("The fee is above what Ownlet pays.");
  const op = tx.operations[0];
  if (op.source && op.source !== src) throw new Refused("The action must come from your own account.");
  if (op.type === "changeTrust") {
    const a = op.line as Asset;
    if (!(a instanceof Asset) || !a.equals(USDC_ASSET)) throw new Refused("Ownlet only sponsors adding USDC.");
    return "add-usdc";
  }
  if (op.type !== "invokeHostFunction") throw new Refused("The relay only pays for Ownlet gift actions.");
  const f = op.func;
  if (f.type !== "hostFunctionTypeInvokeContract") throw new Refused("Unsupported action.");
  const inv = f.invokeContract;
  const target = Address.fromScAddress(inv.contractAddress).toString();
  const fn = inv.functionName.toString();
  const arg = (i: number) => {
    try { return Address.fromScVal(inv.args[i]).toString(); } catch { throw new Refused("Unexpected arguments."); }
  };
  if (target === C.desk && (fn === "buy_gift" || fn === "buy_send" || fn === "buy_drop")) {
    if (arg(0) !== src) throw new Refused("You can only buy with your own account.");
    if (!stockOf(arg(1))) throw new Refused("That stock is not on sale.");
    return `desk.${fn}`;
  }
  if (target === C.vault && fn === "claim") {
    if (arg(1) !== src) throw new Refused("You can only claim into your own account.");
    return "vault.claim";
  }
  if (target === C.vault && (fn === "cancel" || fn === "refund")) return `vault.${fn}`;
  if (target === C.drops && fn === "claim") {
    if (arg(1) !== src) throw new Refused("You can only claim into your own account.");
    return "drops.claim";
  }
  if (target === C.drops && (fn === "close" || fn === "refund")) return `drops.${fn}`;
  if (stockOf(target) && fn === "transfer") {
    if (arg(0) !== src) throw new Refused("You can only send your own shares.");
    return "stock.transfer";
  }
  throw new Refused("The relay only pays for Ownlet gift actions.");
}

export interface Bumped { hash: string; ledger: number; fee: string; kind: string }

/** Check the wallet-signed transaction, wrap it in a fee-bump paid by the sponsor, submit it. */
export async function sponsorSigned(signedXdr: string): Promise<Bumped> {
  let parsed: Transaction | FeeBumpTransaction;
  try { parsed = TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase); } catch { throw new Refused("Could not read the transaction."); }
  if (parsed instanceof FeeBumpTransaction) throw new Refused("Send your own signed transaction, not a fee-bump.");
  const kind = checkInner(parsed);
  const sponsor = sponsorKey();
  const base = String(Math.max(100, Math.ceil(Number(parsed.fee) / 2) + 100));
  const bump = TransactionBuilder.buildFeeBumpTransaction(sponsor, base, parsed, NETWORK.passphrase);
  if (BigInt(bump.fee) > MAX_FEE * 2n) throw new Refused("The fee is above what Ownlet pays.");
  bump.sign(sponsor);
  const res = await rpc.sendTransaction(bump);
  if (res.status === "ERROR") {
    const code = res.errorResult?.result.type ?? "error";
    throw new Error(code === "txFeeBumpInnerFailed" ? "The network refused it. Try again." : `Submission refused: ${code}`);
  }
  const done = await rpc.pollTransaction(res.hash, { attempts: 30, sleepStrategy: () => 1000 });
  if (done.status !== R.Api.GetTransactionStatus.SUCCESS) throw new Error(`Transaction ${res.hash} failed on chain.`);
  return { hash: res.hash, ledger: done.ledger, fee: bump.fee, kind };
}

