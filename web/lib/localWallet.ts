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

export function signLocal(xdr: string): string {
  const kp = savedLocal();
  if (!kp) throw new Error("This browser's wallet is gone. Create or connect a wallet again.");
  const tx = TransactionBuilder.fromXDR(xdr, NETWORK.passphrase);
  tx.sign(kp);
  return tx.toXDR();
}
