"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { isApproved, shareBalance } from "@/lib/chain";

interface WalletState {
  ready: boolean;
  id?: string;
  approved: boolean;
  balance: bigint;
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
  const [balance, setBalance] = useState(0n);

  const load = useCallback(async (w?: string) => {
    if (!w) { setApproved(false); setBalance(0n); return; }
    const [a, b] = await Promise.all([isApproved(w), shareBalance(w).catch(() => 0n)]);
    setApproved(a);
    setBalance(b);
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
    balance,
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
