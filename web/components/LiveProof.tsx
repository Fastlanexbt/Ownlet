"use client";
import { useEffect, useState } from "react";
import { C } from "@/lib/config";
import { stockOf } from "@/lib/config";
import { Gift, Stats, getGift, giftCount, vaultStats } from "@/lib/chain";

export interface Proof { stats: Stats; latest?: Gift; overdue: number; total: number }

export async function loadProof(): Promise<Proof> {
  const [stats, total] = await Promise.all([vaultStats(), giftCount()]);
  const now = Date.now() / 1000;
  let latest: Gift | undefined;
  let overdue = 0;
  const ids = Array.from({ length: total }, (_, i) => total - 1 - i);
  const gifts = await Promise.all(ids.map((i) => getGift(i).catch(() => undefined)));
  for (const g of gifts) {
    if (!g) continue;
    if (!latest && g.status === "Claimed" && stockOf(g.token)) latest = g;
    if (g.status === "Open" && g.expiresAt <= now) overdue++;
  }
  return { stats, latest, overdue, total };
}

export function useProof() {
  const [p, setP] = useState<Proof>();
  useEffect(() => { loadProof().then(setP).catch(() => undefined); }, []);
  return p;
}

export function Figures({ p }: { p?: Proof }) {
  const v = (n?: number) => (n === undefined ? "…" : n.toLocaleString());
  return (
    <div className="figures" aria-live="polite">
      <div><b>{v(p?.stats.created)}</b><span>gifts created</span></div>
      <div><b>{v(p?.stats.claimed)}</b><span>claimed</span></div>
      <div><b>{v(p ? p.stats.refunded + p.stats.cancelled : undefined)}</b><span>returned to sender</span></div>
      <div><b>{v(p?.overdue)}</b><span>expired and not yet returned</span></div>
    </div>
  );
}
