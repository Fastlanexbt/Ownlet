"use client";
import { useEffect, useRef, useState } from "react";
import { TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORK } from "@/lib/config";
import { review, type Review } from "@/lib/txView";
import { Mark } from "./Logo";

interface Pending { xdr: string; address: string; done: (ok: boolean) => void }

/**
 * The signing screen for the wallet made in this browser. Every transaction that wallet signs stops
 * here first, read from the transaction itself. Nothing is signed until the person taps Sign.
 */
export function SignSheet() {
  const [queue, setQueue] = useState<Pending[]>([]);
  const p = queue[0];
  const [more, setMore] = useState(false);
  const signBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let off = false;
    import("@/lib/localWallet").then(({ setApprover }) => {
      if (off) return;
      setApprover((xdr, address) => new Promise<boolean>((done) => { setQueue((q) => [...q, { xdr, address, done }]); }));
    });
    return () => { off = true; import("@/lib/localWallet").then(({ setApprover }) => setApprover(undefined)); };
  }, []);
  useEffect(() => {
    if (!p) return;
    signBtn.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") finish(false); };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  });

  function finish(ok: boolean) { p?.done(ok); setQueue((q) => q.slice(1)); setMore(false); }
  if (!p) return null;
  let r: Review;
  try { r = review(p.xdr, p.address); } catch { r = { title: "Sign a transaction", rows: [], warn: "This transaction could not be read." }; }
  const hash = (() => { try { return Buffer.from(TransactionBuilder.fromXDR(p.xdr, NETWORK.passphrase).hash()).toString("hex"); } catch { return ""; } })();
  return (
    <div className="signback" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) finish(false); }}>
      <div className="signsheet" role="dialog" aria-modal="true" aria-labelledby="sign-title">
        <button className="signx" aria-label="Cancel" onClick={() => finish(false)}>×</button>
        <div className="signbody">
          <span className="signmark"><Mark size={22} /></span>
          <p className="signkicker">Signature request</p>
          <h2 id="sign-title">{r.title}</h2>
          {r.hero ? (
            <div className="signhero">
              <b>{r.hero.big}</b>
              <span>{r.hero.small}</span>
            </div>
          ) : null}
          {r.warn ? <p className="signwarn">{r.warn}</p> : null}
          <dl className="signrows">
            {r.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          {r.more?.length || hash ? (
            <button className="signmore" onClick={() => setMore(!more)} aria-expanded={more}>{more ? "Fewer details" : "More details"}</button>
          ) : null}
          {more ? (
            <>
              <dl className="signrows small">
                {(r.more ?? []).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                {hash ? <div><dt>Hash</dt><dd className="mono">{hash.slice(0, 20)}…</dd></div> : null}
              </dl>
              <textarea readOnly className="mono signraw" value={p.xdr} rows={3} aria-label="Raw transaction (XDR)" />
            </>
          ) : null}
        </div>
        <div className="signbtns">
          <button className="btn quiet" onClick={() => finish(false)}>Cancel</button>
          <button ref={signBtn} className="btn lime" onClick={() => finish(true)}>Sign</button>
        </div>
      </div>
    </div>
  );
}
