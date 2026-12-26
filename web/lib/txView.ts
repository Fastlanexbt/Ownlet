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
  if (a === C.drops) return "Ownlet group gifts";
  if (a === DEPLOYMENT.issuer) return "issuer's treasury";
  if (a === SPONSOR) return "Ownlet fee sponsor";
  const s = stockOf(a);
  if (s) return `${s.symbol} contract`;
  return short(a, 5);
}
const noteRow = (v: unknown): [string, string] | undefined => {
  const t = String(v ?? "");
  if (!t) return undefined;
  return t.startsWith("s1.") ? ["Note", "Sealed: only the gift link can read it"] : ["Note", `“${t}”`];
};
const usd = (raw: bigint) => formatUsd(Number(raw) / 1e7);
const when = (t: bigint | number) => new Date(Number(t) * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** `rows` are the few facts shown up front; `more` opens on request. */
export interface Review { title: string; hero?: { big: string; small: string }; rows: [string, string][]; more?: [string, string][]; warn?: string }

/** What an unsigned transaction will do, in words, for the approval screen. */
export function review(txXdr: string, me: string): Review {
  const tx = TransactionBuilder.fromXDR(txXdr, NETWORK.passphrase) as Transaction;
  const op = tx.operations[0];
  const fee: [string, string] = ["Network fee", "Paid by Ownlet"];
  const common: [string, string][] = [
    ["Network", "Stellar Testnet"],
    ["Signed by", `${short(me, 6)} (your wallet)`],
    ["How the fee is paid", "Ownlet wraps this in a fee-bump. Your XLM doesn't move."],
    ["Valid until", tx.timeBounds?.maxTime && tx.timeBounds.maxTime !== "0" ? when(BigInt(tx.timeBounds.maxTime)) : "no limit"],
  ];
  if (op.type === "manageData" && op.name === "ownlet verify") {
    const val = op.value ? Buffer.from(op.value).toString() : "";
    return {
      title: "Prove this wallet is yours",
      hero: { big: "Free signature", small: "Never sent to the network" },
      rows: [
        ["Says", `you live in ${val.replace("country ", "country code ")}`],
        ["For", "the stock's issuer"],
        ["Cost", "Nothing"],
      ],
      more: [["Network", "Stellar Testnet"], ["Signed by", `${short(me, 6)} (your wallet)`], ["Valid until", tx.timeBounds?.maxTime ? when(BigInt(tx.timeBounds.maxTime)) : ""]],
    };
  }
  if (op.type === "changeTrust") {
    const a = op.line as Asset;
    return { title: "Allow this wallet to hold USDC", hero: { big: "Add USDC", small: "Circle's USDC on Stellar Testnet" }, rows: [["Pays", "Nothing"], fee], more: [["Asset", `${a.code} issued by ${short(a.issuer ?? "", 5)}`], ["Effect", "Adds a USDC trustline"], ...common] };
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
      const shares = formatShares((paid * U) / price);
      const rows: [string, string][] = [
        ["Price", `${usd(price)} a share`],
        ["Goes to", fn === "buy_gift" ? "Gift vault, behind your link" : short(String(n[6]), 6)],
        fee,
      ];
      const more: [string, string][] = [
        ["USDC goes to", "the issuer's treasury"],
        ["Price signed until", when(BigInt(n[4] as bigint))],
      ];
      if (fn === "buy_gift") {
        more.push(["If unopened", `back to you after ${when(BigInt(n[7] as bigint))}`]);
        const nr = noteRow(n[8]);
        if (nr) more.push(nr);
      }
      more.push(["Contract", `Ownlet stock desk ${short(C.desk, 5)}, ${fn}`], ...common);
      return {
        title: fn === "buy_gift" ? `Buy ${st?.company ?? ""} shares as a gift` : `Buy ${st?.company ?? ""} shares and send them`,
        hero: { big: `${usd(paid)} USDC`, small: `for about ${shares} ${st?.symbol ?? "shares"}` },
        rows, more,
      };
    }
    if (target === C.desk && fn === "buy_drop") {
      const st = s(n[1]);
      const paid = BigInt(n[2] as bigint), price = BigInt(n[3] as bigint), people = Number(n[6]);
      const shares = (paid * U) / price;
      const more: [string, string][] = [
        ["Each person can claim", `${formatShares(shares / BigInt(people))} ${st?.symbol ?? ""}, once per wallet`],
        ["Left over", "a remainder too small to split stays in your wallet"],
        ["USDC goes to", "the issuer's treasury"],
        ["Price signed until", when(BigInt(n[4] as bigint))],
        ["If unclaimed", `what's left comes back to you after ${when(BigInt(n[8] as bigint))}`],
      ];
      const nr = noteRow(n[9]);
      if (nr) more.push(nr);
      more.push(["Contract", `Ownlet stock desk ${short(C.desk, 5)}, buy_drop`], ...common);
      return {
        title: `Buy ${st?.company ?? ""} shares as a group gift`,
        hero: { big: `${usd(paid)} USDC`, small: `split among ${people} people, about ${usd(paid / BigInt(people))} each` },
        rows: [["Price", `${usd(price)} a share`], ["Goes to", `Group gift for ${people}, behind one link`], fee],
        more,
      };
    }
    if (target === C.drops && fn === "claim") return { title: `Claim your share of group gift #${n[0]}`, hero: { big: `Group gift #${n[0]}`, small: "one share into this wallet" }, rows: [["Receives", "your wallet"], ["You pay", "Nothing"], fee], more: [["Contract", `Ownlet group gifts ${short(C.drops, 5)}, claim`], ...common] };
    if (target === C.drops && (fn === "close" || fn === "refund")) return { title: `${fn === "close" ? "Close" : "Return"} group gift #${n[0]}`, rows: [["Effect", "Unclaimed shares go back to the sender"], fee], more: common };
    if (target === C.vault && fn === "claim") return { title: `Claim gift #${n[0]}`, hero: { big: `Gift #${n[0]}`, small: "into this wallet" }, rows: [["Receives", "your wallet"], ["You pay", "Nothing"], fee], more: [["Contract", `Ownlet gift vault ${short(C.vault, 5)}, claim`], ...common] };
    if (target === C.vault && (fn === "cancel" || fn === "refund")) return { title: `${fn === "cancel" ? "Cancel" : "Take back"} gift #${n[0]}`, rows: [["Effect", "Shares go back to the sender"], fee], more: common };
    const st = s(target);
    if (st && fn === "transfer") return { title: `Send ${st.symbol}`, hero: { big: `${formatShares(BigInt(n[2] as bigint))} ${st.symbol}`, small: st.company }, rows: [["To", short(String(n[1]), 6)], fee], more: [["Contract", `${st.symbol} ${short(st.contract, 5)}, transfer`], ...common] };
    return { title: `Call ${fn}`, rows: [["Contract", short(target, 6)], fee], more: common, warn: "Ownlet doesn't recognise this action." };
  }
  return { title: op.type, rows: [fee], more: common, warn: "Ownlet doesn't recognise this action." };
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
    } else if (topics[0] === "drop") {
      const d = data as { slots?: number; left?: number };
      const what = topics[1] === "created" ? `opened for ${d?.slots} people` : topics[1] === "claimed" ? `share claimed, ${d?.left} left` : "returned to the sender";
      lines.push(`Group gift #${topics[2]} ${what}`);
    } else if (topics[0] === "desk" && topics[1] === "bought") {
      const d = data as { price: bigint; shares: bigint; usdc: bigint };
      lines.push(`Desk sale recorded at ${usd(BigInt(d.price))} a share`);
    }
  }
  return { status: "SUCCESS", ledger: t.ledger, signer, feePayer, feeXLM: fee, lines };
}

