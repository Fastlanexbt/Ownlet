"use client";
// Reads transactions in plain words: what a transaction will do before it is signed, and what it did
// once it is on chain (from the contract events Stellar returns).
import { Address, Asset, FeeBumpTransaction, StrKey, Transaction, TransactionBuilder, scValToNative, xdr } from "@stellar/stellar-sdk";
import { C, DEPLOYMENT, NETWORK, SPONSOR, USDC, formatShares, formatUsd, short, stockOf } from "./config";
import { rpc } from "./chain";

const U = 10_000_000n;
/** Names for addresses we know. */
export function who(a: string, me?: string): string {
  if (me && a === me) return "your wallet";
  if (a === C.desk) return "Ownlet stock desk";
  if (a === C.vault) return "Ownlet gift vault";
  if (a === DEPLOYMENT.issuer) return "issuer's treasury";
  if (a === SPONSOR) return "Ownlet fee sponsor";
  const s = stockOf(a);
  if (s) return `${s.symbol} contract`;
  return short(a, 5);
}
const usd = (raw: bigint) => formatUsd(Number(raw) / 1e7);
const when = (t: bigint | number) => new Date(Number(t) * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export interface Review { title: string; rows: [string, string][]; warn?: string }

/** What an unsigned transaction will do, in words, for the approval screen. */
export function review(txXdr: string, me: string): Review {
  const tx = TransactionBuilder.fromXDR(txXdr, NETWORK.passphrase) as Transaction;
  const op = tx.operations[0];
  const common: [string, string][] = [
    ["Network", "Stellar Testnet"],
    ["Signed by", `${short(me, 6)} (your wallet)`],
    ["Network fee", "Paid by Ownlet (fee-bump). Your XLM doesn't move."],
    ["Valid until", tx.timeBounds?.maxTime && tx.timeBounds.maxTime !== "0" ? when(BigInt(tx.timeBounds.maxTime)) : "no limit"],
  ];
  if (op.type === "manageData" && op.name === "ownlet verify") {
    const val = op.value ? Buffer.from(op.value).toString() : "";
    return {
      title: "Prove this wallet is yours",
      rows: [
        ["What it says", `This wallet declares ${val.replace("country ", "country code ")} to the stock's issuer`],
        ["Sent to the network", "No. The issuer's server only checks the signature, so it costs nothing."],
        ["Network", "Stellar Testnet"],
        ["Signed by", `${short(me, 6)} (your wallet)`],
        ["Valid until", tx.timeBounds?.maxTime ? when(BigInt(tx.timeBounds.maxTime)) : ""],
      ],
    };
  }
  if (op.type === "changeTrust") {
    const a = op.line as Asset;
    return { title: "Allow this wallet to hold USDC", rows: [["Asset", `${a.code} issued by ${short(a.issuer ?? "", 5)} (Circle, testnet)`], ["Effect", "Adds a USDC trustline. Nothing is paid."], ...common] };
  }
  if (op.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract") {
    const inv = op.func.invokeContract;
    const target = Address.fromScAddress(inv.contractAddress).toString();
    const fn = inv.functionName.toString();
    const n = inv.args.map((v) => { try { return scValToNative(v); } catch { return undefined; } });
    const s = (a: unknown) => stockOf(String(a));
    if (target === C.desk && (fn === "buy_gift" || fn === "buy_send")) {
      const st = s(n[1]);
      const paid = BigInt(n[2] as bigint), price = BigInt(n[3] as bigint);
      const rows: [string, string][] = [
        ["You pay", `${usd(paid)} in USDC, from your wallet to the issuer's treasury`],
        ["You get", `about ${formatShares((paid * U) / price)} ${st?.symbol ?? "shares"} (${st?.company ?? ""})`],
        ["Price", `${usd(price)} a share, signed by the issuer, good until ${when(BigInt(n[4] as bigint))}`],
      ];
      if (fn === "buy_gift") {
        rows.push(["Goes to", "the Ownlet gift vault, behind your link"], ["If unopened", `back to you after ${when(BigInt(n[7] as bigint))}`]);
        if (n[8]) rows.push(["Note", `“${String(n[8])}”`]);
      } else rows.push(["Goes to", `${short(String(n[6]), 6)}, straight to that wallet`]);
      rows.push(["Contract", `Ownlet stock desk ${short(C.desk, 5)}, ${fn}`]);
      return { title: fn === "buy_gift" ? `Buy ${st?.company ?? ""} shares as a gift` : `Buy ${st?.company ?? ""} shares and send them`, rows: [...rows, ...common] };
    }
    if (target === C.vault && fn === "claim") return { title: `Claim gift #${n[0]} into this wallet`, rows: [["Contract", `Ownlet gift vault ${short(C.vault, 5)}, claim`], ["Receives", "your wallet"], ...common] };
    if (target === C.vault && (fn === "cancel" || fn === "refund")) return { title: `${fn === "cancel" ? "Cancel" : "Take back"} gift #${n[0]}`, rows: [["Effect", "The shares go back to the sender's wallet."], ...common] };
    const st = s(target);
    if (st && fn === "transfer") return { title: `Send ${formatShares(BigInt(n[2] as bigint))} ${st.symbol}`, rows: [["To", short(String(n[1]), 6)], ["Contract", `${st.symbol} ${short(st.contract, 5)}, transfer`], ...common] };
    return { title: `Call ${fn}`, rows: [["Contract", short(target, 6)], ...common], warn: "Ownlet doesn't recognise this action." };
  }
  return { title: op.type, rows: common, warn: "Ownlet doesn't recognise this action." };
}

export interface Proof {
  status: string;
  ledger?: number;
  signer: string;
  feePayer: string;
  feeXLM?: string;
  lines: string[];
}

/** What a transaction did on chain, read back from Stellar: signer, fee payer, every token movement. */
export async function proofOf(hash: string, me?: string): Promise<Proof> {
  const t = await rpc.getTransaction(hash);
  if (t.status !== "SUCCESS") return { status: t.status, signer: "", feePayer: "", lines: [] };
  const env = t.envelopeXdr;
  let signer = "", feePayer = "";
  const parsed = TransactionBuilder.fromXDR(env.toXDR("base64"), NETWORK.passphrase);
  if (parsed instanceof FeeBumpTransaction) { feePayer = parsed.feeSource; signer = parsed.innerTransaction.source; }
  else { feePayer = parsed.source; signer = parsed.source; }
  const fee = t.resultXdr ? (Number(t.resultXdr.feeCharged) / 1e7).toFixed(5) : undefined;
  const lines: string[] = [];
  for (const e of (t.events?.contractEventsXdr ?? []).flat() as xdr.ContractEvent[]) {
    const raw = e.contractId as unknown as { toBytes?: () => Uint8Array } | Uint8Array;
    const bytes = raw instanceof Uint8Array ? raw : raw?.toBytes ? raw.toBytes() : undefined;
    if (!bytes) continue;
    const id = StrKey.encodeContract(Buffer.from(bytes));
    const v0 = (e.body as unknown as { v0: { topics: xdr.ScVal[]; data: xdr.ScVal } }).v0;
    const nat = (x: xdr.ScVal) => { try { return scValToNative(x); } catch { return undefined; } };
    const topics = v0.topics.map(nat);
    const data = nat(v0.data);
    if (topics[0] === "transfer") {
      const amt = BigInt(data as bigint);
      const label = id === USDC.contract ? `${usd(amt)} USDC` : `${formatShares(amt)} ${stockOf(id)?.symbol ?? "tokens"}`;
      lines.push(`${label}: ${who(String(topics[1]), me)} → ${who(String(topics[2]), me)}`);
    } else if (topics[0] === "gift") {
      lines.push(`Gift #${topics[2]} ${topics[1]} in the vault`);
    } else if (topics[0] === "desk" && topics[1] === "bought") {
      const d = data as { price: bigint; shares: bigint; usdc: bigint };
      lines.push(`Desk sale recorded at ${usd(BigInt(d.price))} a share`);
    }
  }
  return { status: "SUCCESS", ledger: t.ledger, signer, feePayer, feeXLM: fee, lines };
}

