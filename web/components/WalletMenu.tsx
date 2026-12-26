"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NETWORK, contractUrl, formatUsd, short } from "@/lib/config";
import { useWallet } from "./WalletProvider";

/** The wallet in use, in the header: address, balance, copy, save key, switch or disconnect. */
export function WalletMenu({ clear }: { clear: boolean }) {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", off);
    window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); window.removeEventListener("keydown", esc); };
  }, [open]);
  if (!w.ready) return null;
  if (!w.id) return <Link href="/wallet" className={`pill ${clear ? "glass" : "soft"} walletbtn`}><span className="lg">Connect wallet</span><span className="sm">Connect</span></Link>;
  const kindName = w.kind === "local" ? "Wallet in this browser" : w.kind === "stellar" ? "Stellar wallet" : "Passkey wallet";
  return (
    <div className="walletmenu" ref={box}>
      <button className={`pill ${clear ? "glass" : "soft"} walletbtn`} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <span className="dot" aria-hidden />
        <span className="mono">{short(w.id, 4)}</span>
      </button>
      {open ? (
        <div className="walletpop" role="menu">
          <p className="small muted" style={{ margin: 0 }}>{kindName} · Stellar Testnet</p>
          <code className="mono" style={{ wordBreak: "break-all", fontSize: 12.5 }}>{w.id}</code>
          <p className="small" style={{ margin: 0 }}><span className="num">{formatUsd(w.usdc)}</span> USDC{w.approved ? " · verified by the issuer" : ""}</p>
          <div className="walletpopbtns">
            <button role="menuitem" onClick={async () => { await navigator.clipboard.writeText(w.id!); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy address"}</button>
            <Link role="menuitem" href="/wallet" onClick={() => setOpen(false)}>Your wallet and gifts</Link>
            <a role="menuitem" href={w.kind === "passkey" ? contractUrl(w.id) : `${NETWORK.explorer}/account/${w.id}`} target="_blank" rel="noreferrer">See it on the explorer</a>
            {w.kind === "local" ? <button role="menuitem" onClick={() => { setOpen(false); w.showBackup(); }}>Save the secret key</button> : null}
            <button role="menuitem" className="danger" onClick={() => { setOpen(false); void w.signOut(); }}>{w.kind === "local" ? "Disconnect (the wallet stays in this browser)" : "Disconnect"}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
