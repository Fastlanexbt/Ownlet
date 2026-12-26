"use client";
import { useEffect, useState } from "react";
import { short, txUrl } from "@/lib/config";
import { proofOf, who, type Proof } from "@/lib/txView";

/** What a transaction did, read back from Stellar after it landed: signer, fee payer, every transfer. */
export function TxProof({ hash, me, title = "On chain" }: { hash: string; me?: string; title?: string }) {
  const [p, setP] = useState<Proof>();
  const [err, setErr] = useState<string>();
  useEffect(() => {
    let live = true;
    const go = (n: number) => proofOf(hash, me).then((x) => {
      if (!live) return;
      if (x.status !== "SUCCESS" && n < 5) setTimeout(() => go(n + 1), 1500); else setP(x);
    }).catch((e) => live && setErr(String(e.message ?? e)));
    go(0);
    return () => { live = false; };
  }, [hash, me]);
  return (
    <div className="proofbox">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <b>{title}</b>
        <a className="small" href={txUrl(hash)} target="_blank" rel="noreferrer">Open on the explorer</a>
      </div>
      {err ? <p className="err small">{err}</p> : !p ? <p className="small muted">Reading the transaction from Stellar…</p> : p.status !== "SUCCESS" ? <p className="err small">Status: {p.status}</p> : (
        <>
          <dl className="proofrows">
            <div><dt>Status</dt><dd><span className="chip ok">Confirmed</span> ledger {p.ledger?.toLocaleString()}</dd></div>
            <div><dt>Signed by</dt><dd>{who(p.signer, me)} <span className="mono small">{short(p.signer, 5)}</span></dd></div>
            <div><dt>Fee paid by</dt><dd>{who(p.feePayer, me)}{p.feeXLM ? `, ${p.feeXLM} XLM` : ""}</dd></div>
            <div><dt>Transaction</dt><dd className="mono small">{short(hash, 8)}</dd></div>
          </dl>
          {p.lines.length ? (
            <ul className="prooflines">
              {p.lines.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
