"use client";
import Link from "next/link";
import { C, contractUrl, short } from "@/lib/config";
import { Figures, LatestCertificate, useProof } from "@/components/LiveProof";

export default function Home() {
  const p = useProof();
  return (
    <>
      <section className="wrap wide" style={{ paddingTop: 12 }}>
        <div className="hero">
          <div className="stack">
            <h1>Gift a real stock with a link.</h1>
            <p className="lede">
              They tap once and the share is theirs: no wallet to set up, no fees. The stock&apos;s own rules are checked on
              chain before it lands, so it only reaches someone allowed to hold it.
            </p>
            <div className="row" style={{ maxWidth: 420 }}>
              <Link className="btn" href="/send">Send a share</Link>
              <Link className="btn quiet" href="/rules">How the rules work</Link>
            </div>
          </div>
          <LatestCertificate p={p} />
        </div>
      </section>

      <section className="wrap wide stack">
        <h2>What happens</h2>
        <ol className="flow">
          <li><h3>You lock the share in a vault</h3><p className="muted">The link carries a one-time key. Only its public half goes on chain.</p></li>
          <li><h3>They open the link</h3><p className="muted">A passkey makes their wallet in seconds. Ownlet pays every network fee.</p></li>
          <li><h3>The stock checks them</h3><p className="muted">Verified holder, allowed country. If not, nothing moves and the gift keeps waiting.</p></li>
          <li><h3>Nothing is ever lost</h3><p className="muted">Unclaimed by the date you chose? It goes back to you. Anyone can trigger that; Ownlet can&apos;t keep it.</p></li>
        </ol>
      </section>

      <section className="wrap wide stack">
        <h2>Live from the vault</h2>
        <Figures p={p} />
        <p className="small muted">
          Read from the vault contract <a href={contractUrl(C.vault)} target="_blank" rel="noreferrer" className="mono">{short(C.vault, 6)}</a> on
          Stellar testnet each time this page loads.
        </p>
      </section>

      <section className="wrap wide stack" id="judges">
        <h2>Judges start here</h2>
        <ol className="checklist">
          <li><Link href="/send">Send a share</Link> from one browser or phone, then open the link on another. Takes about a minute.</li>
          <li>On the second device, verify as <b>United States</b> resident to see the stock&apos;s country rule refuse the claim on chain. Then use a third browser verified as Nigeria and claim the same link.</li>
          <li>Check everything without the site: <code>git clone https://github.com/Fastlanexbt/Ownlet &amp;&amp; cd Ownlet &amp;&amp; npm run verify</code></li>
        </ol>
      </section>
    </>
  );
}
