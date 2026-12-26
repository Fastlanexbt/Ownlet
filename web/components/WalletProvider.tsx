"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { classicAccount, holdings as readHoldings, isApproved, usdcBalance } from "@/lib/chain";

export type WalletKind = "local" | "stellar" | "passkey";

interface WalletState {
  ready: boolean;
  id?: string;
  /** "local": a Stellar wallet made in this browser. "stellar": Freighter, xBull, LOBSTR...
   *  "passkey": an Ownlet passkey wallet made earlier on this device. */
  kind?: WalletKind;
  approved: boolean;
  /** Test USDC, 7 decimals. */
  usdc: bigint;
  /** Shares of each listed stock, by contract. */
  holdings: Record<string, bigint>;
  /** For a Stellar wallet: is the account active on testnet, and can it hold USDC. */
  account: { exists: boolean; usdcTrust: boolean };
  connectStellar: () => Promise<string | undefined>;
  /** Make a Stellar wallet in this browser, activate it on testnet and let it hold USDC. */
  createLocal: (onStep?: (s: string) => void) => Promise<string>;
  create: (label: string) => Promise<string>;
  signIn: () => Promise<string | undefined>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<WalletState | null>(null);
const READY = { exists: true, usdcTrust: true };

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [id, setId] = useState<string>();
  const [kind, setKind] = useState<WalletKind>();
  const [approved, setApproved] = useState(false);
  const [usdc, setUsdc] = useState(0n);
  const [holdings, setHoldings] = useState<Record<string, bigint>>({});
  const [account, setAccount] = useState(READY);

  const load = useCallback(async (w?: string) => {
    if (!w) { setApproved(false); setUsdc(0n); setHoldings({}); setAccount(READY); return; }
    const classic = StrKey.isValidEd25519PublicKey(w);
    const acc = classic ? await classicAccount(w).catch(() => ({ exists: false, usdcTrust: false })) : READY;
    setAccount(acc);
    if (classic && !acc.exists) { setApproved(false); setUsdc(0n); setHoldings({}); return; }
    const [a, u, h] = await Promise.all([isApproved(w), acc.usdcTrust ? usdcBalance(w) : Promise.resolve(0n), readHoldings(w).catch(() => ({}))]);
    setApproved(a);
    setUsdc(u);
    setHoldings(h);
  }, []);

  const use = useCallback(async (w: string | undefined, k: WalletKind | undefined) => {
    const { setStellarWallet } = await import("@/lib/wallet");
    setStellarWallet(k === "stellar" || k === "local" ? w : undefined, k === "local");
    // Read the account before showing it, so no step is shown on a guess.
    await load(w);
    setId(w);
    setKind(w ? k : undefined);
  }, [load]);

  useEffect(() => {
    let live = true;
    (async () => {
      const { savedStellar } = await import("@/lib/stellarWallet");
      const { savedLocal } = await import("@/lib/localWallet");
      const loc = savedLocal();
      const s = savedStellar();
      if (loc) {
        if (live) await use(loc.publicKey(), "local");
      } else if (s) {
        if (live) await use(s, "stellar");
      } else {
        const { restore } = await import("@/lib/wallet");
        const w = await restore();
        if (live) await use(w, w ? "passkey" : undefined);
      }
      if (live) setReady(true);
    })();
    return () => { live = false; };
  }, [use]);

  const value: WalletState = {
    ready,
    id,
    kind,
    approved,
    usdc,
    holdings,
    account,
    connectStellar: async () => {
      const { connectStellar } = await import("@/lib/stellarWallet");
      const a = await connectStellar();
      if (a) await use(a, "stellar");
      return a;
    },
    createLocal: async (onStep) => {
      const { createLocal } = await import("@/lib/localWallet");
      const { addUsdcTrustline, setStellarWallet } = await import("@/lib/wallet");
      const kp = createLocal();
      const a = kp.publicKey();
      setStellarWallet(a, true);
      try {
        onStep?.("Opening your wallet on testnet…");
        const r = await fetch("/api/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: a }) });
        const j = await r.json().catch(() => ({}));
        if (!j.success) throw new Error(j.error || "Could not open the wallet on testnet. Try again.");
        onStep?.("Sign to let it hold USDC…");
        await addUsdcTrustline(a);
      } finally {
        // Show the wallet only now, set up or not; a step left undone is offered again.
        await use(a, "local");
      }
      return a;
    },
    create: async (label) => {
      const { createWallet } = await import("@/lib/wallet");
      const w = await createWallet(label);
      await use(w, "passkey");
      return w;
    },
    signIn: async () => {
      const { signIn } = await import("@/lib/wallet");
      const w = await signIn();
      await use(w, w ? "passkey" : undefined);
      return w;
    },
    signOut: async () => {
      if (kind === "local") {
        const { forgetLocal } = await import("@/lib/localWallet");
        forgetLocal();
      } else if (kind === "stellar") {
        const { disconnectStellar } = await import("@/lib/stellarWallet");
        await disconnectStellar();
      } else {
        const { signOut } = await import("@/lib/wallet");
        await signOut();
      }
      await use(undefined, undefined);
    },
    refresh: () => load(id),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}
