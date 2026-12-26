"use client";
// A Stellar wallet made in this browser, for people who have none: a fresh Stellar key kept in this
// browser's storage. No passkey, no seed phrase to write down. It signs like any Stellar wallet, after
// the person approves each signature, and Ownlet pays its fees through /api/sponsor.
//
// The key is stored on its own ("ownlet.local") and is never removed by disconnecting or switching to
// another wallet. Only "Delete it from this browser" removes it.
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "./config";

const LOCAL = "ownlet.local";
const ACTIVE = "ownlet.wallet";

function migrate() {
  try {
    const old = JSON.parse(localStorage.getItem(ACTIVE) ?? "null");
    if (old?.kind === "local" && typeof old.secret === "string") {
      if (!localStorage.getItem(LOCAL)) localStorage.setItem(LOCAL, JSON.stringify({ secret: old.secret, savedAt: 0 }));
      localStorage.setItem(ACTIVE, JSON.stringify({ kind: "local" }));
    }
  } catch { /* nothing to migrate */ }
}

/** The browser wallet's key, whether or not it is the wallet in use. */
export function storedLocal(): Keypair | undefined {
  migrate();
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL) ?? "null");
    return typeof v?.secret === "string" ? Keypair.fromSecret(v.secret) : undefined;
  } catch {
    return undefined;
  }
}
/** The browser wallet, if it is the wallet in use. */
export function savedLocal(): Keypair | undefined {
  const kp = storedLocal();
  try {
    return kp && JSON.parse(localStorage.getItem(ACTIVE) ?? "null")?.kind === "local" ? kp : undefined;
  } catch {
    return undefined;
  }
}
/** Make the browser wallet (or reuse the one this browser already has) and use it. */
export function createLocal(): { kp: Keypair; fresh: boolean } {
  const had = storedLocal();
  const kp = had ?? Keypair.random();
  if (!had) localStorage.setItem(LOCAL, JSON.stringify({ secret: kp.secret(), savedAt: 0 }));
  localStorage.setItem(ACTIVE, JSON.stringify({ kind: "local" }));
  return { kp, fresh: !had };
}
/** Stop using the browser wallet. Its key stays in this browser. */
export function deactivateLocal() {
  try { if (JSON.parse(localStorage.getItem(ACTIVE) ?? "null")?.kind === "local") localStorage.removeItem(ACTIVE); } catch { /* ignore */ }
}
/** Remove the browser wallet's key for good. */
export function deleteLocal() {
  localStorage.removeItem(LOCAL);
  deactivateLocal();
}
export function localSecret(): string | undefined {
  return storedLocal()?.secret();
}
export function markSaved() {
  const kp = storedLocal();
  if (kp) localStorage.setItem(LOCAL, JSON.stringify({ secret: kp.secret(), savedAt: Date.now() }));
}
export function isSaved(): boolean {
  try { return Number(JSON.parse(localStorage.getItem(LOCAL) ?? "null")?.savedAt ?? 0) > 0; } catch { return false; }
}

/** Every signature waits for the person's approval on the signing screen. */
type Approver = (xdr: string, address: string) => Promise<boolean>;
let approver: Approver | undefined;
export function setApprover(f: Approver | undefined) { approver = f; }

export async function signLocal(xdr: string): Promise<string> {
  const kp = storedLocal();
  if (!kp) throw new Error("This browser's wallet is gone. Create or connect a wallet again.");
  if (!approver) throw new Error("The signing screen isn't ready. Reload the page.");
  if (!(await approver(xdr, kp.publicKey()))) throw new Error("You declined to sign. Nothing was sent.");
  const tx = TransactionBuilder.fromXDR(xdr, NETWORK.passphrase);
  tx.sign(kp);
  return tx.toXDR();
}
