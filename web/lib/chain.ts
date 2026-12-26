// Chain helpers shared by the browser and the server.
import {
  rpc as R,
  Account,
  Address,
  Contract,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { C, NETWORK, SPONSOR, STOCKS, USDC } from "./config";
import { whenFree } from "./busy";

export const rpc = new R.Server(NETWORK.rpcUrl);

export type GiftStatus = "Open" | "Claimed" | "Refunded" | "Cancelled";
export interface Gift {
  id: number;
  sender: string;
  token: string;
  amount: bigint;
  claimKey: string; // hex
  createdAt: number;
  expiresAt: number;
  note: string;
  status: GiftStatus;
  recipient?: string;
  closedAt: number;
}
export interface Stats {
  created: number;
  claimed: number;
  refunded: number;
  cancelled: number;
}

/** Read-only call: simulated with the sponsor's address as the (never signing) source. */
export async function view(contract: string, fn: string, ...args: xdr.ScVal[]): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(SPONSOR, "0"), { fee: "100", networkPassphrase: NETWORK.passphrase })
    .addOperation(new Contract(contract).call(fn, ...args))
    .setTimeout(30)
    .build();
  const sim = await whenFree(() => rpc.simulateTransaction(tx));
  if (R.Api.isSimulationError(sim)) throw new ChainError(sim.error);
  return sim.result ? scValToNative(sim.result.retval) : undefined;
}

export const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
export const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });
export const u64 = (n: bigint | number) => nativeToScVal(BigInt(n), { type: "u64" });
export const addr = (a: string) => new Address(a).toScVal();
export const str = (s: string) => nativeToScVal(s, { type: "string" });
export const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(Buffer.from(b));

function toGift(id: number, g: Record<string, unknown>): Gift {
  return {
    id,
    sender: String(g.sender),
    token: String(g.token),
    amount: BigInt(g.amount as bigint),
    claimKey: Buffer.from(g.claim_key as Uint8Array).toString("hex"),
    createdAt: Number(g.created_at),
    expiresAt: Number(g.expires_at),
    note: String(g.note ?? ""),
    status: (Array.isArray(g.status) ? g.status[0] : g.status) as GiftStatus,
    recipient: g.recipient ? String(g.recipient) : undefined,
    closedAt: Number(g.closed_at),
  };
}

export async function getGift(id: number): Promise<Gift> {
  return toGift(id, (await view(C.vault, "get", u32(id))) as Record<string, unknown>);
}
export async function giftIdForKey(pub: Uint8Array): Promise<number> {
  return Number(await view(C.vault, "id_for_key", bytes(pub)));
}
export async function giftsOf(sender: string): Promise<number[]> {
  return ((await view(C.vault, "gifts_of", addr(sender))) as number[]).map(Number);
}
export async function vaultStats(): Promise<Stats> {
  const s = (await view(C.vault, "stats")) as Record<string, number>;
  return { created: s.created, claimed: s.claimed, refunded: s.refunded, cancelled: s.cancelled };
}
export async function giftCount(): Promise<number> {
  return Number(await view(C.vault, "count"));
}
export async function tokenBalance(token: string, who: string): Promise<bigint> {
  return BigInt((await view(token, "balance", addr(who))) as bigint);
}
export const shareBalance = (who: string) => tokenBalance(C.token, who);
export const usdcBalance = (who: string) => tokenBalance(USDC.contract, who).catch(() => 0n);
/** Every listed stock this account holds, by contract. */
export async function holdings(who: string): Promise<Record<string, bigint>> {
  const r = await Promise.all(STOCKS.map((s) => tokenBalance(s.contract, who).catch(() => 0n)));
  return Object.fromEntries(STOCKS.map((s, i) => [s.contract, r[i]]));
}
export async function claimMessage(id: number, recipient: string): Promise<Uint8Array> {
  return new Uint8Array((await view(C.vault, "claim_message", u32(id), addr(recipient))) as Uint8Array);
}
// ---- group gifts (drops) ---------------------------------------------------------------------
export type DropStatus = "Open" | "Done" | "Closed" | "Refunded";
export interface Drop {
  id: number;
  sender: string;
  token: string;
  perClaim: bigint;
  slots: number;
  claimed: number;
  createdAt: number;
  expiresAt: number;
  note: string;
  status: DropStatus;
  closedAt: number;
}
export async function getDrop(id: number): Promise<Drop> {
  const g = (await view(C.drops, "get", u32(id))) as Record<string, unknown>;
  return {
    id,
    sender: String(g.sender),
    token: String(g.token),
    perClaim: BigInt(g.per_claim as bigint),
    slots: Number(g.slots),
    claimed: Number(g.claimed),
    createdAt: Number(g.created_at),
    expiresAt: Number(g.expires_at),
    note: String(g.note ?? ""),
    status: (Array.isArray(g.status) ? g.status[0] : g.status) as DropStatus,
    closedAt: Number(g.closed_at),
  };
}
export async function dropIdForKey(pub: Uint8Array): Promise<number> {
  return Number(await view(C.drops, "id_for_key", bytes(pub)));
}
export async function dropsOf(sender: string): Promise<number[]> {
  return ((await view(C.drops, "drops_of", addr(sender))) as number[]).map(Number);
}
export async function hasClaimedDrop(id: number, who: string): Promise<boolean> {
  return Boolean(await view(C.drops, "has_claimed", u32(id), addr(who)));
}
export async function dropClaimMessage(id: number, recipient: string): Promise<Uint8Array> {
  return new Uint8Array((await view(C.drops, "claim_message", u32(id), addr(recipient))) as Uint8Array);
}
/** What a link key opens: a one-person gift in the vault, or a group gift in the drops contract. */
export async function openLinkKey(pub: Uint8Array): Promise<{ kind: "gift"; id: number } | { kind: "drop"; id: number } | null> {
  const [g, d] = await Promise.allSettled([giftIdForKey(pub), dropIdForKey(pub)]);
  if (g.status === "fulfilled") return { kind: "gift", id: g.value };
  if (d.status === "fulfilled") return { kind: "drop", id: d.value };
  return null;
}

/** True once the issuer has registered an identity for this account. */
export async function isApproved(account: string): Promise<boolean> {
  try {
    await view(C.identityVerifier, "verify_identity", addr(account));
    return true;
  } catch {
    return false;
  }
}

// ---- errors ----------------------------------------------------------------------------------
export class ChainError extends Error {
  code?: string;
  constructor(raw: string) {
    const code = raw.match(/Error\((Contract|Auth|Crypto|Value|Context|Budget), #?\w+\)/)?.[0];
    super(explain(code, raw));
    this.code = code;
  }
}
const KNOWN: Record<string, string> = {
  "Error(Contract, #321)": "This wallet is not verified by the stock's issuer yet.",
  "Error(Contract, #387)": "This stock cannot be held by residents of that country, so the issuer's rules refused it.",
  "Error(Contract, #303)": "Not enough shares to send.",
  "Error(Contract, #1)": "No gift found for this link.",
  "Error(Contract, #2)": "This gift was already claimed, cancelled or returned.",
  "Error(Contract, #3)": "This gift has expired. It goes back to the sender.",
  "Error(Contract, #4)": "This gift has not expired yet.",
  "Error(Contract, #5)": "Enter an amount above zero.",
  "Error(Contract, #6)": "Pick an expiry between 1 hour and 90 days.",
  "Error(Contract, #7)": "The note is too long.",
  "Error(Contract, #8)": "This link key was already used.",
  "Error(Contract, #9)": "This wallet has reached its gift limit.",
  "Error(Crypto, InvalidInput)": "This link is not valid for this gift.",
  "Error(Contract, #10)": "Not enough USDC in your wallet.",
  "Error(Contract, #13)": "This account can't receive USDC yet.",
};
export function explain(code: string | undefined, raw = ""): string {
  if (code && KNOWN[code]) return KNOWN[code];
  return code ? `The network refused it (${code}).` : raw.slice(0, 200) || "Something went wrong.";
}

/** Messages for the stock desk's own errors (its numbers overlap with the vault's). */
const DESK: Record<string, string> = {
  "Error(Contract, #1)": "That stock isn't on sale right now.",
  "Error(Contract, #2)": "The price quote ran out. Get a fresh price and try again.",
  "Error(Contract, #3)": "The price quote was refused.",
  "Error(Contract, #4)": "The price quote was refused.",
  "Error(Contract, #5)": "Pick an amount between $1 and $1,000.",
  "Error(Contract, #6)": "That amount is too small to buy any of this stock.",
  "Error(Contract, #7)": "The desk has run out of this stock.",
  "Error(Contract, #11)": "Pick at least $1 for each person in the group.",
  "Error(Crypto, InvalidInput)": "The price quote's signature was refused.",
};
/** Messages for the drops contract's own errors. */
const DROPS: Record<string, string> = {
  "Error(Contract, #1)": "No group gift found for this link.",
  "Error(Contract, #2)": "This group gift is finished: every share was claimed, or the sender closed it.",
  "Error(Contract, #3)": "This group gift has expired. What's left goes back to the sender.",
  "Error(Contract, #4)": "This group gift has not expired yet.",
  "Error(Contract, #10)": "A group gift is for 2 to 500 people.",
  "Error(Contract, #11)": "This wallet already claimed its share of this group gift.",
  "Error(Crypto, InvalidInput)": "This link is not valid for this group gift.",
};
export function explainDrop(e: unknown): string {
  if (e instanceof ChainError && e.code) {
    if (/#3\d\d\)/.test(e.code)) return e.message;
    if (DROPS[e.code]) return DROPS[e.code];
  }
  return String((e as Error)?.message ?? e);
}

/** Turn an error from a desk purchase into a plain message. */
export function explainDesk(e: unknown): string {
  if (e instanceof ChainError && e.code) {
    // Errors from the stock token or USDC keep their usual meaning.
    if (/#3\d\d\)|#10\)|#13\)/.test(e.code)) return e.message;
    if (DESK[e.code]) return DESK[e.code];
  }
  return String((e as Error)?.message ?? e);
}

/** A classic Stellar account's state on testnet: does it exist, can it hold Circle's USDC. */
export async function classicAccount(account: string): Promise<{ exists: boolean; usdcTrust: boolean }> {
  const r = await fetch(`https://horizon-testnet.stellar.org/accounts/${account}`, { cache: "no-store" });
  if (r.status === 404) return { exists: false, usdcTrust: false };
  if (!r.ok) throw new Error(`Horizon ${r.status}`);
  const j = (await r.json()) as { balances: { asset_code?: string; asset_issuer?: string }[] };
  const [code, issuer] = USDC.asset.split(":");
  return { exists: true, usdcTrust: j.balances.some((b) => b.asset_code === code && b.asset_issuer === issuer) };
}
