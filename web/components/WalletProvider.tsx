"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { holdings as readHoldings, isApproved, usdcBalance } from "@/lib/chain";

interface WalletState {
  ready: boolean;
  id?: string;
  approved: boolean;
  /** Test USDC, 7 decimals. */
  usdc: bigint;
  /** Shares of each listed stock, by contract. */
  holdings: Record<string, bigint>;
  create: (label: string) => Promise<string>;
  signIn: () => Promise<string | undefined>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<WalletState | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [id, setId] = useState<string>();
  const [approved, setApproved] = useState(false);
  const [usdc, setUsdc] = useState(0n);
  const [holdings, setHoldings] = useState<Record<string, bigint>>({});

  const load = useCallback(async (w?: string) => {
    if (!w) { setApproved(false); setUsdc(0n); setHoldings({}); return; }
    const [a, u, h] = await Promise.all([isApproved(w), usdcBalance(w), readHoldings(w).catch(() => ({}))]);
    setApproved(a);
    setUsdc(u);
    setHoldings(h);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      const { restore } = await import("@/lib/wallet");
      const w = await restore();
      if (!live) return;
      setId(w);
      await load(w);
      setReady(true);
    })();
    return () => { live = false; };
  }, [load]);

  const value: WalletState = {
    ready,
    id,
    approved,
    usdc,
    holdings,
    create: async (label) => {
      const { createWallet } = await import("@/lib/wallet");
      const w = await createWallet(label);
      setId(w);
      await load(w);
      return w;
    },
    signIn: async () => {
      const { signIn } = await import("@/lib/wallet");
      const w = await signIn();
      setId(w);
      await load(w);
      return w;
    },
    signOut: async () => {
      const { signOut } = await import("@/lib/wallet");
      await signOut();
      setId(undefined);
      await load(undefined);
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
