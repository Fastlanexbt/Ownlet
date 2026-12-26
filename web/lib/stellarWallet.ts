"use client";
// Ordinary Stellar wallets (Freighter, xBull, LOBSTR, Albedo, Hana, Rabet, ...) through the Stellar
// Wallets Kit. The wallet signs its own transactions; /api/sponsor wraps them in a fee-bump so
// Ownlet pays the fee.
import type { StellarWalletsKit as Kit } from "@creit.tech/stellar-wallets-kit/sdk";
import { NETWORK } from "./config";

const KEY = "ownlet.wallet";
let ready: Promise<typeof Kit> | null = null;

function kit(): Promise<typeof Kit> {
  ready ??= (async () => {
    const [{ StellarWalletsKit }, { defaultModules }, { Networks }] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit/sdk"),
      import("@creit.tech/stellar-wallets-kit/modules/utils"),
      import("@creit.tech/stellar-wallets-kit/types"),
    ]);
    StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET, authModal: { showInstallLabel: true } });
    return StellarWalletsKit;
  })();
  return ready;
}

/** The Stellar wallet this browser connected before, if any (no prompt). */
export function savedStellar(): string | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v?.kind === "stellar" && typeof v.address === "string" ? v.address : undefined;
  } catch {
    return undefined;
  }
}

/** Open the wallet picker and connect. Undefined if the picker was closed; throws if the wallet is
 *  set to another network or refuses. */
export async function connectStellar(): Promise<string | undefined> {
  const k = await kit();
  let address: string;
  try {
    ({ address } = await k.authModal());
  } catch (e) {
    const err = e as { code?: number; message?: string };
    if (err?.code === -1) return undefined;
    throw new Error(err?.message || "The wallet did not connect.");
  }
  try {
    const n = await k.getNetwork();
    if (n?.networkPassphrase && n.networkPassphrase !== NETWORK.passphrase) {
      throw new Error("Your wallet is on another network. Switch it to Testnet, then connect again.");
    }
  } catch (e) {
    if (String((e as Error).message).includes("Switch it to Testnet")) throw e;
    // Some wallets can't report their network; signing names the network anyway.
  }
  localStorage.setItem(KEY, JSON.stringify({ kind: "stellar", address }));
  return address;
}

export async function disconnectStellar() {
  localStorage.removeItem(KEY);
  try { await (await kit()).disconnect(); } catch { /* already disconnected */ }
}

export async function signWithStellar(xdr: string, address: string): Promise<string> {
  const k = await kit();
  try {
    const { signedTxXdr } = await k.signTransaction(xdr, { networkPassphrase: NETWORK.passphrase, address });
    return signedTxXdr;
  } catch (e) {
    const err = e as { message?: string };
    throw new Error(err?.message ? `Your wallet didn't sign: ${err.message}` : "Your wallet didn't sign.");
  }
}
