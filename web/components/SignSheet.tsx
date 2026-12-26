"use client";
import { useEffect, useRef, useState } from "react";
import { TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "@/lib/config";
import { review, type Review } from "@/lib/txView";
import { Mark } from "./Logo";

interface Pending { xdr: string; address: string; done: (ok: boolean) => void }

/**
 * The signing screen for the wallet made in this browser. Every transaction that wallet signs stops
 * here first: what it does, how much, to whom, on which network, who pays the fee. Nothing is signed
 * until the person taps Sign.
 */
export function SignSheet() {
  const [queue, setQueue] = useState<Pending[]>([]);
  const p = queue[0];
  const [raw, setRaw] = useState(false);
  const signBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let off = false;
    import("@/lib/localWallet").then(({ setApprover }) => {
      if (off) return;
      setApprover((xdr, address) => new Promise<boolean>((done) => { setRaw(false); setQueue((q) => [...q, { xdr, address, done }]); }));
    });
    return () => { off = true; import("@/lib/localWallet").then(({ setApprover }) => setApprover(undefined)); };
  }, []);
  useEffect(() => {
    if (!p) return;
    signBtn.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") finish(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });

  function finish(ok: boolean) { p?.done(ok); setQueue((q) => q.slice(1)); setRaw(false); }
  if (!p) return null;
  let r: Review;
  try { r = review(p.xdr, p.address); } catch { r = { title: "Sign a transaction", rows: [], warn: "This transaction could not be read." }; }
  const hash = (() => { try { return Buffer.from(TransactionBuilder.fromXDR(p.xdr, NETWORK.passphrase).hash()).toString("hex"); } catch { return ""; } })();
  return (
    <div className="signback" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) finish(false); }}>
      <div className="signsheet" role="dialog" aria-modal="true" aria-labelledby="sign-title">
        <div className="signhead">
          <span className="signmark"><Mark size={16} /></span>
          <div>
            <p className="small muted" style={{ margin: 0 }}>Signature request · your wallet</p>
            <h2 id="sign-title">{r.title}</h2>
          </div>
        </div>
        {r.warn ? <p className="err">{r.warn}</p> : null}
        <dl className="signrows">
          {r.rows.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        <button className="linkish small" onClick={() => setRaw(!raw)} aria-expanded={raw}>{raw ? "Hide the raw transaction" : "Show the raw transaction"}</button>
        {raw ? (
          <div className="stack" style={{ gap: 6 }}>
            <p className="small muted" style={{ margin: 0 }}>Transaction hash {hash.slice(0, 16)}… (Ownlet's fee-bump wraps it; this is what your key signs)</p>
            <textarea readOnly className="mono" value={p.xdr} rows={4} style={{ fontSize: 12 }} aria-label="Raw transaction (XDR)" />
          </div>
        ) : null}
        <div className="signbtns">
          <button className="btn quiet big" onClick={() => finish(false)}>Cancel</button>
          <button ref={signBtn} className="btn lime big" onClick={() => finish(true)}>Sign</button>
        </div>
      </div>
    </div>
  );
}
