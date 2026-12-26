"use client";
import { useEffect, useState } from "react";
import { TOKEN } from "@/lib/config";
import { Mark } from "../Logo";

const STEPS = [
  { title: "They open your link", text: "A gift page shows the share, your note, and when it waits until. No app to install." },
  { title: "One click makes the wallet", text: "A Stellar wallet in the browser, or the one they already have. Ownlet pays the network fee." },
  { title: "The issuer verifies them", text: "They say where they live. On testnet this is a demo step; in production a KYC provider confirms it." },
  { title: "The stock checks the claim", text: "Verified holder, allowed country, the issuer's rule modules. All on chain, on the transfer itself." },
  { title: "The share is theirs", text: "It sits in their own wallet, about 25 seconds after they opened the link." },
];
const DUR = 3600;

function Status() {
  return (
    <div className="status"><span>9:41</span><span>● ● ●</span></div>
  );
}

function Screens({ i }: { i: number }) {
  const sym = `${TOKEN.symbol} shares`;
  return (
    <>
      <div className={`pscreen${i === 0 ? " on" : ""}`}>
        <Status />
        <div className="urlbar">ownlet.vercel.app/g#••••••</div>
        <div className="app">
          <div className="pcard">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="small muted" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                <span style={{ width: 22, height: 22, borderRadius: 7, background: "#121212", display: "grid", placeItems: "center" }}><Mark size={13} /></span>A gift of shares
              </span>
              <span className="chip vi" style={{ fontSize: 11.5, padding: "4px 8px" }}>Waiting for you</span>
            </div>
            <p className="big">1.5</p>
            <p className="small muted">{sym}</p>
            <p className="small" style={{ background: "var(--field)", borderRadius: 12, padding: "10px 12px", marginTop: 12 }}>“Happy birthday. Your first share.”</p>
          </div>
          <p style={{ fontWeight: 600, fontSize: 21, letterSpacing: "-0.03em", lineHeight: 1.15, marginTop: 4 }}>Someone sent you a share</p>
          <p className="small muted">Claim it in three steps. You pay nothing.</p>
          <div className="pbtn lime">Make my wallet</div>
        </div>
      </div>

      <div className={`pscreen${i === 1 ? " on" : ""}`}>
        <Status />
        <div className="urlbar">ownlet.vercel.app/g#••••••</div>
        <div className="app" style={{ opacity: 0.35 }}>
          <div className="pcard"><p className="big">1.5</p><p className="small muted">{sym}</p></div>
        </div>
        <div className="sheet">
          <p style={{ fontWeight: 600 }}>Create your wallet</p>
          <div className="fp">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#d8f35c" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M7 11a5 5 0 0 1 10 0v1M5.5 15c.3-1.3.5-2.6.5-4M12 11v3c0 2-.7 3.9-2 5.5M15 13.5c0 2.3-.6 4.5-1.8 6.4M18 12.5c0 1.9-.3 3.7-.9 5.4M9 13c0 1.6-.4 3.2-1.2 4.6" /></svg>
          </div>
          <p className="small muted">Touch the sensor to continue</p>
          <div className="check-row" style={{ borderBottom: 0, marginTop: 8 }}><span className="muted">Network fee</span><span className="chip vi" style={{ fontSize: 12 }}>Paid by Ownlet</span></div>
        </div>
      </div>

      <div className={`pscreen${i === 2 ? " on" : ""}`}>
        <Status />
        <div className="urlbar">ownlet.vercel.app/g#••••••</div>
        <div className="app">
          <p style={{ fontWeight: 600, fontSize: 19, letterSpacing: "-0.02em" }}>Get verified</p>
          <p className="small muted">A regulated stock only goes to holders its issuer has verified.</p>
          <div>
            <p className="small" style={{ fontWeight: 500, marginBottom: 6 }}>Country of residence</p>
            <div style={{ background: "var(--field)", border: "1px solid var(--line)", borderRadius: 12, padding: "12px 14px", display: "flex", justifyContent: "space-between" }}><span>Nigeria</span><span className="muted">▾</span></div>
          </div>
          <div className="pcard" style={{ display: "grid", gap: 6 }}>
            <div className="check-row"><span>Identity contract</span><span className="chip ok" style={{ fontSize: 12 }}>Created</span></div>
            <div className="check-row"><span>KYC claim signed</span><span className="chip ok" style={{ fontSize: 12 }}>Added</span></div>
            <div className="check-row" style={{ borderBottom: 0 }}><span>Registered with country</span><span className="chip ok" style={{ fontSize: 12 }}>Done</span></div>
          </div>
          <div className="pbtn">Verified</div>
        </div>
      </div>

      <div className={`pscreen${i === 3 ? " on" : ""}`}>
        <Status />
        <div className="urlbar">ownlet.vercel.app/g#••••••</div>
        <div className="app">
          <p style={{ fontWeight: 600, fontSize: 19, letterSpacing: "-0.02em" }}>Claiming…</p>
          <p className="small muted">The share leaves the vault through the stock&apos;s own contract.</p>
          <div className="pcard">
            <div className="check-row"><span>Link key signature</span><span className="chip ok" style={{ fontSize: 12 }}>Valid</span></div>
            <div className="check-row"><span>Your wallet&apos;s approval</span><span className="chip ok" style={{ fontSize: 12 }}>Valid</span></div>
            <div className="check-row"><span>Verified holder</span><span className="chip ok" style={{ fontSize: 12 }}>Passed</span></div>
            <div className="check-row"><span>Country allowed</span><span className="chip ok" style={{ fontSize: 12 }}>Passed</span></div>
            <div className="check-row" style={{ borderBottom: 0 }}><span>Rule modules</span><span className="chip ok" style={{ fontSize: 12 }}>Passed</span></div>
          </div>
          <p className="small muted" style={{ textAlign: "center" }}>A US resident would be refused here, and nothing would move.</p>
        </div>
      </div>

      <div className={`pscreen${i === 4 ? " on" : ""}`}>
        <Status />
        <div className="urlbar">ownlet.vercel.app/wallet</div>
        <div className="app">
          <div className="pcard" style={{ position: "relative", overflow: "hidden" }}>
            <div className="halo" style={{ position: "absolute", right: -50, top: -60, width: 180, height: 180, borderRadius: "50%", background: "radial-gradient(circle, rgba(216,243,92,.8), rgba(216,243,92,0) 68%)" }} />
            <span className="chip ok" style={{ fontSize: 12, position: "relative" }}>Yours</span>
            <p className="big" style={{ position: "relative" }}>1.5</p>
            <p className="small muted">{sym}</p>
          </div>
          <p style={{ fontWeight: 600, fontSize: 21, letterSpacing: "-0.03em", lineHeight: 1.15 }}>The share is yours.</p>
          <div className="pcard">
            <div className="check-row"><span className="muted">Link to owned</span><b>24.5 s</b></div>
            <div className="check-row"><span className="muted">You paid</span><b>Nothing</b></div>
            <div className="check-row" style={{ borderBottom: 0 }}><span className="muted">Crypto needed</span><b>None</b></div>
          </div>
        </div>
      </div>
    </>
  );
}

export function PhoneDemo() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setAuto(false);
  }, []);
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => setI((x) => (x + 1) % STEPS.length), DUR);
    return () => clearTimeout(t);
  }, [i, auto]);
  return (
    <div className="demo">
      <ol className="demo-steps" style={{ ["--dur" as string]: `${DUR}ms` }}>
        {STEPS.map((s, k) => (
          <li key={s.title}>
            <button aria-current={k === i} onClick={() => { setI(k); setAuto(false); }}>
              <span className="n">{k + 1}</span>
              <span><b>{s.title}</b><span className="t">{s.text}</span></span>
              {auto ? <span className="bar"><i key={`${k}-${i}`} /></span> : null}
            </button>
          </li>
        ))}
      </ol>
      <div className="phone-wrap" aria-hidden="true">
        <div className="phone"><div className="screen"><div className="island" /><Screens i={i} /></div></div>
      </div>
    </div>
  );
}
