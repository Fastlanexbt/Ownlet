"use client";
// A Stellar wallet made in this browser, for people who have none: a fresh Stellar key kept in this
// browser's storage. No passkey, no seed phrase to write down. It signs like any Stellar wallet and
// Ownlet pays its fees through /api/sponsor. Testnet demo: the key can be shown and saved from the
// wallet page; clearing the browser's data removes it.
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "./config";

const KEY = "ownlet.wallet";

export function savedLocal(): Keypair | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v?.kind === "local" && typeof v.secret === "string" ? Keypair.fromSecret(v.secret) : undefined;
  } catch {
    return undefined;
  }
}

export function createLocal(): Keypair {
  const kp = Keypair.random();
  localStorage.setItem(KEY, JSON.stringify({ kind: "local", secret: kp.secret() }));
  return kp;
}

export function forgetLocal() {
  localStorage.removeItem(KEY);
}

export function localSecret(): string | undefined {
  return savedLocal()?.secret();
}

/** Every signature waits for the person's approval on the signing screen. */
type Approver = (xdr: string, address: string) => Promise<boolean>;
let approver: Approver | undefined;
export function setApprover(f: Approver | undefined) { approver = f; }

export async function signLocal(xdr: string): Promise<string> {
  const kp = savedLocal();
  if (!kp) throw new Error("This browser's wallet is gone. Create or connect a wallet again.");
  if (!approver) throw new Error("The signing screen isn't ready. Reload the page.");
  if (!(await approver(xdr, kp.publicKey()))) throw new Error("You declined to sign. Nothing was sent.");
  const tx = TransactionBuilder.fromXDR(xdr, NETWORK.passphrase);
  tx.sign(kp);
  return tx.toXDR();
}
