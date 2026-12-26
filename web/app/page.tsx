"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BLOCKED, C, TOKEN, contractUrl, countryName, formatShares, short } from "@/lib/config";
import { GiftCard } from "@/components/GiftCard";
import { useProof } from "@/components/LiveProof";

const PRESETS = [
  { id: "birthday", label: "Birthday", note: "Happy birthday. Your first share." },
  { id: "abroad", label: "Family abroad", note: "From all of us at home. Hold it and watch it grow." },
  { id: "thanks", label: "Just because", note: "A small piece of a big company, for you." },
];

function Composer() {
  const router = useRouter();
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [amount, setAmount] = useState("1");
  const [days, setDays] = useState(7);
  const [note, setNote] = useState(PRESETS[0].note);
  const go = () => router.push(`/send?amount=${encodeURIComponent(amount)}&days=${days}&note=${encodeURIComponent(note)}`);
  return (
    <div className="shell">
      <div className="panel" style={{ padding: 24 }}>
        <div className="tabs" role="tablist" aria-label="Occasion">
          {PRESETS.map((p) => (
            <button key={p.id} role="tab" aria-selected={preset === p.id} onClick={() => { setPreset(p.id); setNote(p.note); }}>{p.label}</button>
          ))}
        </div>
        <hr className="dash" />
        <div className="row">
          <div>
            <label htmlFor="h-amt">Shares to give</label>
            <input id="h-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" />
          </div>
          <div>
            <label htmlFor="h-days">Claim within</label>
            <select id="h-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={1}>1 day</option>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <label htmlFor="h-note">Note</label>
          <input id="h-note" value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} />
        </div>
        <hr className="dash" />
        <div className="row composer-foot" style={{ alignItems: "center" }}>
          <p className="small muted" style={{ flex: 2 }}>{TOKEN.symbol} on Stellar testnet. Unclaimed shares come back to you.</p>
          <button className="btn" style={{ flex: "0 0 auto" }} onClick={go}>Create gift link</button>
        </div>
      </div>
    </div>
  );
}

function Stats() {
  const p = useProof();
  const v = (n?: number) => (n === undefined ? "…" : n.toLocaleString());
  return (
    <section className="night">
      <div className="wrap block center">
        <span className="eyebrow">Live from the vault contract on Stellar testnet</span>
        <div className="stats" aria-live="polite">
          <div><b>{v(p?.stats.created)}</b><span>Gifts created</span></div>
          <div><b>{v(p?.stats.claimed)}</b><span>Claimed</span></div>
          <div><b>{v(p ? p.stats.refunded + p.stats.cancelled : undefined)}</b><span>Returned to the sender</span></div>
          <div><b>{v(p?.overdue)}</b><span>Expired, not yet returned</span></div>
        </div>
        <p className="small" style={{ color: "#8a8a8a", marginTop: 36 }}>
          Read from <a href={contractUrl(C.vault)} target="_blank" rel="noreferrer" style={{ color: "#cfcfcf" }} className="mono">{short(C.vault, 6)}</a> each time this page loads.
        </p>
      </div>
    </section>
  );
}

function Problems() {
  return (
    <section className="wrap block">
      <div className="center stack">
        <span className="eyebrow">The problem</span>
        <h2>Giving someone a stock<span className="soft">is harder than it should be.</span></h2>
      </div>
      <div className="grid3">
        <article className="problem">
          <div className="art">
            <div className="mini">
              {[566, ...BLOCKED].map((c) => (
                <div className="line" key={c}>
                  <span>{countryName(c)}</span>
                  {BLOCKED.includes(c) ? <span className="chip no">Not allowed</span> : <span className="chip ok">Allowed</span>}
                </div>
              ))}
            </div>
          </div>
          <span className="n">01</span>
          <h3>Not everyone may hold it</h3>
          <p>Tokenized US stocks are geo-restricted. A gift that ignored the rules would be a problem for the issuer and a dead end for the person receiving it.</p>
          <p className="src">Source: <a href="https://support.kraken.com/gb/articles/xstocks-availability">Kraken, xStocks availability</a></p>
        </article>
        <article className="problem">
          <div className="art">
            <div className="mini">
              <div className="line"><span className="muted">US adults with an unspent gift card</span><b className="num">47%</b></div>
              <div className="line"><span className="muted">Average value sitting unused</span><b className="num">$187</b></div>
              <div className="line"><span className="muted">In total</span><b className="num">$23B</b></div>
              <div className="line"><span className="chip lime">Unclaimed shares go back to the sender</span></div>
            </div>
          </div>
          <span className="n">02</span>
          <h3>Gifts that are never used</h3>
          <p>Money given as a card or voucher often goes unspent. An Ownlet gift that isn&apos;t claimed in time returns to whoever sent it.</p>
          <p className="src">Source: <a href="https://www.thenationalnews.com/business/economy/2023/12/28/heres-what-happens-to-the-billions-in-gift-cards-that-go-unspent-each-christmas">Bankrate survey, via AP</a></p>
        </article>
        <article className="problem">
          <div className="art">
            <div className="mini">
              <div className="line"><span className="muted" style={{ textDecoration: "line-through" }}>Open a brokerage account</span></div>
              <div className="line"><span className="muted" style={{ textDecoration: "line-through" }}>Send account details to the giver</span></div>
              <div className="line"><span className="muted" style={{ textDecoration: "line-through" }}>Wait for the transfer</span></div>
              <div className="line"><span>Open the link, use your passkey</span><span className="chip ok">Owned</span></div>
            </div>
          </div>
          <span className="n">03</span>
          <h3>An account before a gift</h3>
          <p>Today the person receiving a stock needs a brokerage account first. With Ownlet they open a link and their phone&apos;s passkey makes the wallet.</p>
          <p className="src">Source: <a href="https://www.aol.com/finance/stock-holiday-gift-110006270.html">AOL Finance, gifting stock</a></p>
        </article>
      </div>
    </section>
  );
}

function HowItWorks() {
  const plain = { boxShadow: "none", padding: 0, maxWidth: "none" };
  return (
    <section className="wrap block" id="how">
      <div className="center stack">
        <span className="eyebrow">How it works</span>
        <h2>A link that carries a share,<span className="soft">and the rules that come with it.</span></h2>
      </div>
      <div className="grid2">
        <article className="feature f-lime">
          <h3>The link is the key</h3>
          <p>Each gift has its own one-time key. Its secret half lives only in the link, after the #, which browsers never send to a server.</p>
          <div className="screen">
            <div className="row" style={{ alignItems: "center" }}>
              <code style={{ flex: 3, background: "#f3f3f2", padding: "10px 12px", borderRadius: 10 }}>ownlet…/g#Qm4x…9Lw</code>
              <span className="chip lime" style={{ flex: "0 0 auto" }}>Copy link</span>
            </div>
            <div className="mini" style={plain}>
              <div className="line"><span className="muted">On chain</span><span>the key&apos;s public half</span></div>
              <div className="line"><span className="muted">In the link</span><span>the secret half</span></div>
              <div className="line"><span className="muted">On Ownlet&apos;s servers</span><b>nothing</b></div>
            </div>
          </div>
        </article>
        <article className="feature f-violet">
          <h3>The stock checks every claim</h3>
          <p>The share leaves the vault through the stock&apos;s own contract. If the person isn&apos;t a verified holder in an allowed country, the claim is undone and the gift keeps waiting.</p>
          <div className="screen">
            <div className="mini" style={plain}>
              <div className="line"><span>Verified holder</span><span className="chip ok">Passed</span></div>
              <div className="line"><span>Country of residence allowed</span><span className="chip ok">Passed</span></div>
              <div className="line"><span>Issuer&apos;s rule modules</span><span className="chip ok">Passed</span></div>
              <div className="line"><span className="muted">Resident in the US</span><span className="chip no">Refused on chain</span></div>
            </div>
          </div>
        </article>
        <article className="feature f-pink">
          <h3>A passkey, no fees</h3>
          <p>The person receiving it makes a wallet with their fingerprint or face. Ownlet pays every network fee, so they never need crypto.</p>
          <div className="screen">
            <div className="row" style={{ alignItems: "center" }}>
              <div style={{ width: 44, height: 44, borderRadius: 14, background: "#121212", display: "grid", placeItems: "center", flex: "0 0 44px" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#d8f35c" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M7 11a5 5 0 0 1 10 0v1M5.5 15c.3-1.3.5-2.6.5-4M12 11v3c0 2-.7 3.9-2 5.5M15 13.5c0 2.3-.6 4.5-1.8 6.4M18 12.5c0 1.9-.3 3.7-.9 5.4M9 13c0 1.6-.4 3.2-1.2 4.6" /></svg>
              </div>
              <div style={{ flex: 3 }}><b>Create your wallet</b><div className="small muted">Use your passkey to continue</div></div>
            </div>
            <div className="mini" style={plain}>
              <div className="line"><span className="muted">Network fee</span><span className="chip vi">Paid by Ownlet</span></div>
              <div className="line"><span className="muted">Seed phrase to write down</span><b>None</b></div>
            </div>
          </div>
        </article>
        <article className="feature f-night">
          <h3>Nothing is ever lost</h3>
          <p>Not claimed by the date you picked? The share goes back to you. Anyone can trigger that, and the vault can only send it to the sender.</p>
          <div className="screen">
            <div className="mini" style={plain}>
              <div className="line"><span>Gift created</span><span className="muted small">Day 0</span></div>
              <div className="line"><span>Waiting in the vault</span><span className="muted small">Days 1–7</span></div>
              <div className="line"><span>Back with the sender</span><span className="chip lime">Returned</span></div>
              <div className="line"><span className="muted">Vault admin who could keep it</span><b>None</b></div>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}

function Preview() {
  const p = useProof();
  const [tab, setTab] = useState<"waiting" | "refused" | "yours">("yours");
  const g = p?.latest;
  const amount = g ? formatShares(g.amount) : "1.5";
  const note = g?.note || "Happy birthday. Your first share.";
  const sym = `${TOKEN.symbol} shares`;
  const card =
    tab === "waiting" ? <GiftCard amount={amount} symbol={sym} note={note} rows={[["Claim by", "within 7 days"], ["If unclaimed", "comes back to the sender"]]} state={{ text: "Waiting for you" }} />
    : tab === "refused" ? <GiftCard amount={amount} symbol={sym} note={note} rows={[["Claimed by", "a verified US resident"], ["Result", "refused on chain, error #387"], ["The gift", "still waiting in the vault"]]} state={{ text: "Refused by the rules", tone: "refuse" }} />
    : <GiftCard amount={amount} symbol={sym} note={note} rows={g ? [["From", <span key="f" className="mono">{short(g.sender, 5)}</span>], ["Owner", <span key="o" className="mono">{short(g.recipient ?? "", 5)}</span>], ["Claimed", new Date(g.closedAt * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })]] : [["Owner", "the person who opened the link"]]} state={{ text: g ? `Gift #${g.id}, live` : "Yours", tone: "ok" }} />;
  return (
    <section className="wrap block">
      <div className="center stack">
        <span className="eyebrow">What they see</span>
        <h2>One gift,<span className="soft">three ways it can go.</span></h2>
        <div className="tabs" role="tablist" aria-label="Gift state" style={{ marginTop: 26 }}>
          <button role="tab" aria-selected={tab === "waiting"} onClick={() => setTab("waiting")}>Waiting</button>
          <button role="tab" aria-selected={tab === "refused"} onClick={() => setTab("refused")}>Refused by the rules</button>
          <button role="tab" aria-selected={tab === "yours"} onClick={() => setTab("yours")}>Claimed</button>
        </div>
      </div>
      <div className="glow" style={{ marginTop: 34 }}>
        <div style={{ maxWidth: 460, margin: "0 auto" }}>{card}</div>
        {tab === "yours" && g ? <p className="small muted center" style={{ marginTop: 16 }}>The latest real claimed gift, read from the vault.</p> : null}
      </div>
    </section>
  );
}

function Judges() {
  return (
    <section className="wrap block" id="judges">
      <div className="center stack">
        <span className="eyebrow">Judges start here</span>
        <h2>Check it in three minutes,<span className="soft">or with one command.</span></h2>
      </div>
      <div className="grid3">
        <div className="card stack">
          <span className="chip">1 minute</span>
          <h3>Send a share</h3>
          <p className="muted">On one browser: create a passkey wallet, verify as Nigeria, take 5 test shares, make a link.</p>
          <Link href="/send" className="btn">Send a share</Link>
        </div>
        <div className="card stack">
          <span className="chip">1 minute</span>
          <h3>Watch the rules refuse</h3>
          <p className="muted">Open the link on a second browser, verify as a United States resident and claim: refused on chain. Then claim from a third browser verified as Nigeria.</p>
          <Link href="/rules" className="btn quiet">See the rules</Link>
        </div>
        <div className="card stack">
          <span className="chip">2 minutes</span>
          <h3>Verify without the site</h3>
          <code style={{ background: "#f3f3f2", padding: 12, borderRadius: 12, display: "block" }}>git clone https://github.com/Fastlanexbt/Ownlet &amp;&amp; cd Ownlet &amp;&amp; npm install &amp;&amp; npm run verify</code>
          <a href="https://github.com/Fastlanexbt/Ownlet" className="btn quiet">Open the repo</a>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="photo" role="img" aria-label="Hands holding a wrapped gift" />
        <div className="wrap">
          <div className="copy">
            <h1>Gift a real stock<span className="soft">with a link.</span></h1>
            <p className="lede">They tap once and the share is theirs: no wallet to set up, no fees. The stock&apos;s own rules are checked on chain before it lands.</p>
            <div className="ctas">
              <Link href="/send" className="pill lime">Send a share</Link>
              <a href="#how" className="pill glass">How it&apos;s checked</a>
            </div>
          </div>
          <div className="over"><Composer /></div>
        </div>
      </section>
      <Stats />
      <Problems />
      <HowItWorks />
      <Preview />
      <Judges />
    </>
  );
}
