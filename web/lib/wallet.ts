"use client";
// Passkey wallet (OpenZeppelin smart account via Smart Account Kit). Fees go through /api/relay.
import { Buffer } from "buffer";
import { whenFree } from "./busy";
import { SmartAccountKit, IndexedDBStorage } from "smart-account-kit";
import { Account, Asset, Contract, Operation, TransactionBuilder, rpc as R, xdr } from "@stellar/stellar-sdk";
import { NETWORK, SMART_ACCOUNT, SPONSOR, USDC } from "./config";
import { signWithStellar } from "./stellarWallet";
import { ChainError, rpc } from "./chain";

let kit: SmartAccountKit | null = null;
export function getKit(): SmartAccountKit {
  if (kit) return kit;
  kit = new SmartAccountKit({
    rpcUrl: NETWORK.rpcUrl,
    networkPassphrase: NETWORK.passphrase,
    accountWasmHash: SMART_ACCOUNT.accountWasmHash,
    webauthnVerifierAddress: SMART_ACCOUNT.webauthnVerifier,
    relayerUrl: `${window.location.origin}/api/relay`,
    rpName: "Ownlet",
    storage: new IndexedDBStorage(),
  });
  return kit;
}

export const walletId = (): string | undefined => (kit?.isConnected ? (kit as unknown as { contractId?: string }).contractId : undefined);

/** Restore a wallet used before on this device, without prompting. */
export async function restore(): Promise<string | undefined> {
  try {
    const r = await getKit().connectWallet();
    return r ? walletId() : undefined;
  } catch {
    return undefined;
  }
}
export async function createWallet(label: string): Promise<string> {
  const r = await getKit().createWallet("Ownlet", label || "Ownlet wallet", { autoSubmit: true });
  return r.contractId;
}
/** Sign in with an existing passkey (also works on a new device that has the passkey synced). */
export async function signIn(): Promise<string | undefined> {
  await getKit().connectWallet({ prompt: true });
  return walletId();
}
export async function signOut() {
  await getKit().disconnect();
}

export interface Relayed { hash: string; fee?: string; ledger?: number }

/** Which kind of wallet the app is using right now: a passkey wallet, or an ordinary Stellar wallet. */
let stellarAddress: string | undefined;
let stellarLocal = false;
/** Use a Stellar account for wallet actions: one made in this browser (`local`) or a connected wallet. */
export function setStellarWallet(address: string | undefined, local = false) { stellarAddress = address; stellarLocal = local; }

/**
 * Call `fn` on `contract` as the connected wallet, with Ownlet paying the fee.
 *  - Stellar wallet: build the transaction from the wallet's own account, simulate, let the wallet
 *    sign it, and hand it to /api/sponsor, which wraps it in a fee-bump.
 *  - Passkey wallet: simulate, sign the wallet's authorization with the passkey, and hand
 *    { func, auth } to the relay.
 */
export async function callAsWallet(contract: string, fn: string, args: xdr.ScVal[]): Promise<Relayed> {
  if (stellarAddress) return callAsStellar(stellarAddress, new Contract(contract).call(fn, ...args));
  const k = getKit();
  const op = new Contract(contract).call(fn, ...args);
  const tx = new TransactionBuilder(new Account(SPONSOR, "0"), { fee: "100", networkPassphrase: NETWORK.passphrase })
    .addOperation(op)
    .setTimeout(60)
    .build();
  const sim = await whenFree(() => rpc.simulateTransaction(tx));
  if (R.Api.isSimulationError(sim)) throw new ChainError(sim.error);
  const latest = (await rpc.getLatestLedger()).sequence;
  const auth: string[] = [];
  for (const entry of sim.result?.auth ?? []) {
    if (entry.credentials.type === "sorobanCredentialsSourceAccount") throw new Error("Unexpected approval request.");
    // One context rule id per authorized call in the tree (OpenZeppelin smart accounts require
    // context_rule_ids.len() == auth_contexts.len()); every call here uses the default rule, 0.
    const calls = countCalls(entry.rootInvocation);
    const signed = await k.signAuthEntry(entry.toXDR("base64"), { expiration: latest + 100, contextRuleIds: Array(calls).fill(0) });
    auth.push(signed);
  }
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: new Contract(contract).address().toScAddress(),
      functionName: fn,
      args,
    }),
  ).toXDR("base64");
  return relay({ func, auth });
}

async function callAsStellar(address: string, op: xdr.Operation): Promise<Relayed> {
  const acct = await rpc.getAccount(address).catch(() => { throw new Error("This wallet isn't active on testnet yet."); });
  let tx = new TransactionBuilder(acct, { fee: "100", networkPassphrase: NETWORK.passphrase }).addOperation(op).setTimeout(180).build();
  if (tx.operations[0].type === "invokeHostFunction") {
    try {
      tx = await whenFree(() => rpc.prepareTransaction(tx));
    } catch (e) {
      throw new ChainError(String((e as Error).message ?? e));
    }
  }
  const signed = stellarLocal ? await (await import("./localWallet")).signLocal(tx.toXDR()) : await signWithStellar(tx.toXDR(), address);
  const r = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ xdr: signed }) });
  const j = await r.json().catch(() => ({}));
  if (!j.success) {
    if (j.code) { const e = new ChainError(j.code); if (!/^The network refused/.test(j.error ?? "")) e.message = j.error; throw e; }
    throw new Error(j.error || `Ownlet could not pay the fee (${r.status}).`);
  }
  return j.data;
}

/**
 * Prove a Stellar wallet is yours: it signs a short transaction that names the country you declare,
 * valid for 5 minutes and never sent to the network (so it costs nothing). The issuer's server checks
 * the signature against the account before it registers the wallet.
 */
export async function proveOwnership(address: string, country: number): Promise<string> {
  const acct = await rpc.getAccount(address).catch(() => { throw new Error("This wallet isn't active on testnet yet."); });
  const tx = new TransactionBuilder(acct, { fee: "100", networkPassphrase: NETWORK.passphrase })
    .addOperation(Operation.manageData({ name: "ownlet verify", value: `country ${country}` }))
    .setTimeout(300)
    .build();
  return stellarLocal ? (await import("./localWallet")).signLocal(tx.toXDR()) : signWithStellar(tx.toXDR(), address);
}

/** Let a Stellar wallet hold Circle's USDC (a trustline). Ownlet pays the fee. */
export async function addUsdcTrustline(address: string): Promise<Relayed> {
  const [code, issuer] = USDC.asset.split(":");
  return callAsStellar(address, Operation.changeTrust({ asset: new Asset(code, issuer) }));
}

function countCalls(inv: xdr.SorobanAuthorizedInvocation): number {
  return 1 + inv.subInvocations.reduce((n, s) => n + countCalls(s), 0);
}

/** Submit a call that needs no wallet approval (e.g. refund), still fee-sponsored. */
export async function callSponsored(contract: string, fn: string, args: xdr.ScVal[]): Promise<Relayed> {
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({ contractAddress: new Contract(contract).address().toScAddress(), functionName: fn, args }),
  ).toXDR("base64");
  return relay({ func, auth: [] });
}

async function relay(body: { func: string; auth: string[] }): Promise<Relayed> {
  const r = await fetch("/api/relay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.success) {
    // Keep the contract's error code so the page can explain it in context.
    if (j.code) { const e = new ChainError(j.code); if (!/^The network refused/.test(j.error ?? "")) e.message = j.error; throw e; }
    throw new Error(j.error || `Relay refused (${r.status}).`);
  }
  return j.data;
}

// ---- link keys -------------------------------------------------------------------------------
// The link key is a random Ed25519 key. Its secret lives only after the # in the gift link, which
// browsers never send to a server. The vault stores only the public half.
import { Keypair } from "@stellar/stellar-sdk";
export function newLinkKey(): { secret: Uint8Array; pub: Uint8Array } {
  const kp = Keypair.random();
  return { secret: new Uint8Array(kp.rawSecretKey()), pub: new Uint8Array(kp.rawPublicKey()) };
}
export function linkPub(secret: Uint8Array): Uint8Array {
  return new Uint8Array(Keypair.fromRawEd25519Seed(Buffer.from(secret)).rawPublicKey());
}
export function signWithLink(secret: Uint8Array, msg: Uint8Array): Uint8Array {
  return new Uint8Array(Keypair.fromRawEd25519Seed(Buffer.from(secret)).sign(Buffer.from(msg)));
}
// base64url by hand: the browser Buffer polyfill does not support that encoding.
export const encodeLink = (secret: Uint8Array) =>
  Buffer.from(secret).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function decodeLink(s: string): Uint8Array | null {
  try {
    if (!/^[A-Za-z0-9_-]{43}$/.test(s)) return null;
    const b = Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + "=", "base64");
    return b.length === 32 ? new Uint8Array(b) : null;
  } catch {
    return null;
  }
}
