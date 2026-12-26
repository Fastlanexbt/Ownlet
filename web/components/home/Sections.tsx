import Link from "next/link";
import { BLOCKED, C, DEPLOYMENT, TOKEN, contractUrl, countryName, short } from "@/lib/config";
import ev from "@/lib/evidence.json";

const fmt = (n: number | null, d = 1) => (n === null ? "…" : n.toFixed(d));

/* ------------------------------------------------------------------ who it's for */
export function UseCases() {
  const uses = [
    {
      img: "/use-family.jpg", alt: "An older couple waving at a phone during a video call", tag: "Family abroad",
      title: "Send a share home",
      text: "A son working in Dubai sends his parents in Lagos a share they can hold, with a note. They open the link on their phone and it is theirs.",
      quote: "From all of us here. Hold it and watch it grow.",
    },
    {
      img: "/use-milestone.jpg", alt: "A graduate blowing confetti", tag: "Milestones",
      title: "Mark a moment that matters",
      text: "Graduations, birthdays, a first job. A gift of a real company lasts longer than a card, and it can be part of a share.",
      quote: "Congratulations. Your first piece of the market.",
    },
    {
      img: "/use-first.jpg", alt: "A young woman smiling at her phone", tag: "First investors",
      title: "Start someone investing",
      text: "For someone who has never had a brokerage account, the first share can arrive as a link, with the rules already checked for them.",
      quote: "No account forms. Just open it.",
    },
  ];
  return (
    <section className="wrap block">
      <div className="sec-head">
        <span className="eyebrow">Who it&apos;s for</span>
        <h2>Made for the people<span className="soft">you want to give to.</span></h2>
        <p className="lede">Ownlet works for anyone with a phone. The person receiving the share doesn&apos;t need crypto, a brokerage account or an app.</p>
      </div>
      <div className="uses">
        {uses.map((u) => (
          <article className="use" key={u.tag}>
            <div className="img" role="img" aria-label={u.alt} style={{ backgroundImage: `url(${u.img})` }}><span className="chip">{u.tag}</span></div>
            <div className="txt">
              <h3>{u.title}</h3>
              <p>{u.text}</p>
              <p className="quote">“{u.quote}”</p>
            </div>
          </article>
        ))}
      </div>
      <p className="small muted center" style={{ marginTop: 18 }}>Example scenarios. Photos from Unsplash.</p>
    </section>
  );
}

/* ------------------------------------------------------------------ journey */
export function Journey() {
  const steps = [
    { who: "You", title: "Lock the share in the vault", text: "You pick an amount, a note and how long they have. The shares move from your passkey wallet into the Ownlet vault contract. Ownlet pays the fee." },
    { who: "You", title: "Send the link", text: "The link carries a one-time key after the #. Only its public half is on chain, and browsers never send the part after the # to a server." },
    { who: "Them", title: "Open it and make a wallet", text: "Their phone's passkey creates an OpenZeppelin smart account. No seed phrase, no XLM needed." },
    { who: "Issuer", title: "Get verified", text: "The issuer registers their identity and country of residence. On testnet this is a demo step; in production a KYC provider does it." },
    { who: "Chain", title: "Claim, with the stock's rules", text: "The vault checks the link-key signature and their passkey approval, then calls the stock's transfer. The stock checks identity, country and its rule modules. Any refusal undoes the whole claim." },
    { who: "Anyone", title: "Or it comes back", text: "If nobody eligible claims it by the date you chose, anyone can trigger the refund, and the vault can only send it to you. You can also cancel any time before a claim." },
  ];
  return (
    <section className="white">
      <div className="wrap block">
        <div className="sec-head">
          <span className="eyebrow">How a gift moves</span>
          <h2>Six steps,<span className="soft">every one on chain.</span></h2>
          <p className="lede">Nothing here is simulated. Each step is a Stellar testnet transaction you can open on the explorer.</p>
        </div>
        <div className="journey">
          <ol className="tl">
            {steps.map((s, k) => (
              <li key={s.title}>
                <span className="k">{k + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
                <span className={`chip who ${s.who === "Chain" ? "vi" : s.who === "Them" ? "lime" : ""}`}>{s.who}</span>
              </li>
            ))}
          </ol>
          <div className="sticky-card stack">
            <div className="codecard" aria-label="The vault's claim function, simplified">
              <div className="c">{"// contracts/vault/src/lib.rs (simplified)"}</div>
              <div><span className="v">pub fn</span> <span className="g">claim</span>(id, recipient, signature) {"{"}</div>
              <div>&nbsp;&nbsp;recipient.<span className="g">require_auth</span>();<span className="c">{"   // their passkey"}</span></div>
              <div>&nbsp;&nbsp;<span className="v">let</span> g = load(id);</div>
              <div>&nbsp;&nbsp;require_open(g); not_expired(g);</div>
              <div>&nbsp;&nbsp;<span className="v">let</span> msg = claim_message(id, recipient);</div>
              <div>&nbsp;&nbsp;ed25519_verify(g.claim_key, msg, signature);<span className="c">{" // the link"}</span></div>
              <div>&nbsp;&nbsp;mark_claimed(g, recipient);</div>
              <div>&nbsp;&nbsp;token.<span className="g">transfer</span>(vault, recipient, g.amount);</div>
              <div className="c">{"  // ↑ the stock's own rules run here: identity,"}</div>
              <div className="c">{"  //   country, compliance. A refusal reverts all of it."}</div>
              <div>{"}"}</div>
            </div>
            <div className="card stack" style={{ padding: 22 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <b>The vault on Stellar testnet</b>
                <a className="chip" href={contractUrl(C.vault)} target="_blank" rel="noreferrer">{short(C.vault, 6)} ↗</a>
              </div>
              <p className="small muted">No admin, no upgrade, no pause, no withdraw. Its functions are create, claim, cancel and refund, plus read-only views. <code>npm run verify</code> lists them from the code running on chain.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ comparison */
export function Compare() {
  const rows: [string, React.ReactNode, React.ReactNode, React.ReactNode][] = [
    ["What they receive", "Store credit", "A share", <>A share <span className="src">{TOKEN.symbol} is a test asset on testnet</span></>],
    ["What they need first", "Nothing", <>A brokerage account<span className="src">Source: AOL Finance</span></>, "A phone with a passkey"],
    ["Sent as a link", "Often, as an e-gift card", "No", "Yes"],
    ["Who checks they may hold it", "Not applicable", "The broker", "The stock's own contract, on chain, on every claim"],
    ["If it's never used", <>Value often sits unspent<span className="src">47% of US adults hold an unspent card (Bankrate)</span></>, "Not applicable", "Goes back to the sender"],
    ["Fees for the person receiving", "None", "Depends on the broker", "None. Ownlet pays the network fee"],
  ];
  return (
    <section className="wrap block">
      <div className="sec-head">
        <span className="eyebrow">Compared</span>
        <h2>A gift card&apos;s ease,<span className="soft">with a real share inside.</span></h2>
      </div>
      <div className="compare-wrap">
        <table className="compare">
          <thead>
            <tr><th></th><th>Gift card</th><th>Stock transfer through a broker</th><th className="us">Ownlet</th></tr>
          </thead>
          <tbody>
            {rows.map(([l, a, b, c]) => (
              <tr key={l}><td className="label">{l}</td><td>{a}</td><td>{b}</td><td className="us">{c}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ proof */
export function Proof() {
  const sponsor = ev.costWalletXLM !== null && ev.costClaimXLM !== null ? ev.costWalletXLM + ev.costClaimXLM : null;
  const samples = ev.attackSamples.filter((s) => /unverified|blocked|wrong link|reuse Bob|twice|sponsor's XLM|stranger/.test(s.name)).slice(0, 6);
  return (
    <section className="night">
      <div className="wrap block">
        <div className="sec-head">
          <span className="eyebrow">Proof, not promises</span>
          <h2 style={{ color: "#fff" }}>Measured on chain,<span className="soft" style={{ color: "#8a8a8a" }}>attacked before you see it.</span></h2>
          <p className="lede" style={{ color: "#a3a3a3" }}>Three browsers with their own passkeys ran the whole flow against the contracts. Then fresh accounts tried to break it. Every number below comes from those runs, and you can repeat them.</p>
        </div>
        <div className="proofgrid">
          <div className="metric"><b>{fmt(ev.openToOwnSeconds)}<small>s</small></b><span>From opening the link to owning the share, for a new user (wallet, verification and claim)</span></div>
          <div className="metric"><b>{sponsor === null ? "…" : sponsor.toFixed(3)}<small>XLM</small></b><span>What Ownlet pays to give a new person a wallet and deliver their gift</span></div>
          <div className="metric"><b>{ev.attacksRefused}<small>/ {ev.attacksTotal}</small></b><span>Attacks refused: forged passkeys, replayed links, sponsor-drain attempts and more</span></div>
          <div className="metric"><b>{ev.verifyPassed ?? "…"}<small>checks</small></b><span>Read-only checks anyone can run against testnet with one command, no keys needed</span></div>
        </div>
        <div className="attacks">
          <div className="list">
            {samples.map((s) => (
              <div className="arow" key={s.name}>
                <div>{s.name.charAt(0).toUpperCase() + s.name.slice(1)}<small>{s.outcome.replace(/^HTTP (\d+): /, "HTTP $1, ")}</small></div>
                <span className="chip dark-ok">Refused</span>
              </div>
            ))}
            <div className="arow">
              <div>Another wallet&apos;s passkey signs a claim into yours<small>failed on chain</small></div>
              <span className="chip dark-ok">Refused</span>
            </div>
          </div>
          <div className="codecard" style={{ background: "#1b1b1b", border: "1px solid #2a2a2a", alignSelf: "start" }}>
            <div className="c"># check everything yourself</div>
            <div>git clone https://github.com/Fastlanexbt/Ownlet</div>
            <div>cd Ownlet &amp;&amp; npm install</div>
            <div><span className="g">npm run verify</span><span className="c">{"       # read-only, no keys"}</span></div>
            <div><span className="g">npm run attacks</span><span className="c">{"      # fresh testnet accounts"}</span></div>
            <div><span className="g">npm run e2e</span><span className="c">{"          # 3 browsers, real passkeys"}</span></div>
            <br />
            <div className="c"># {ev.e2ePassed}/{ev.e2eTotal} end-to-end checks passed on {ev.e2eRanAt.slice(0, 10)}</div>
            <div className="c"># gift link {fmt(ev.giftSeconds)} s · wallet {fmt(ev.walletSeconds)} s · claim fee {ev.costClaimXLM} XLM</div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ boundaries */
export function Boundaries() {
  const can = [
    ["Pay network fees", "Through a relay that only pays for Ownlet wallets and vault actions."],
    ["Run the demo issuer on testnet", "Verifying holders and handing out test shares. A real stock has its own regulated issuer."],
    ["Return expired gifts", "A daily job triggers the refund. Anyone else can too."],
  ];
  const cannot = [
    ["Move or keep a gift through the vault", "The vault has no admin, no upgrade and no withdraw function."],
    ["Read the link key", "The secret stays after the # in the link. Browsers don't send it to servers."],
    ["Act as your wallet", "Every approval comes from your passkey. The relay refuses anything signed by its own account."],
  ];
  return (
    <section className="wrap block">
      <div className="sec-head">
        <span className="eyebrow">Trust</span>
        <h2>What Ownlet can do,<span className="soft">and what it can&apos;t.</span></h2>
      </div>
      <div className="bounds">
        <div className="card">
          <h3><span className="ic yes" style={{ width: 26, height: 26 }}>✓</span>Ownlet can</h3>
          <ul>{can.map(([a, b]) => <li key={a}><span className="ic yes">✓</span><div>{a}<span className="m">{b}</span></div></li>)}</ul>
        </div>
        <div className="card">
          <h3><span className="ic no" style={{ width: 26, height: 26 }}>✕</span>Ownlet can&apos;t</h3>
          <ul>{cannot.map(([a, b]) => <li key={a}><span className="ic no">✕</span><div>{a}<span className="m">{b}</span></div></li>)}</ul>
        </div>
      </div>
      <p className="note small" style={{ marginTop: 16, maxWidth: 900 }}>
        One honest caveat: a regulated token lets its issuer freeze holders and force transfers, and the vault is a holder like any other. On testnet Ownlet also plays the issuer, so here the same operator holds those token powers. With a real stock, the issuer is a separate regulated company. <a href="https://github.com/Fastlanexbt/Ownlet/blob/main/docs/security.md">Security notes</a>
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ stack */
export function Stack() {
  const icon = (d: string) => (
    <span className="ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d8f35c" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg></span>
  );
  const tiles = [
    { i: "M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10", t: "Soroban gift vault", p: "Rust smart contract. Link-key signatures, expiry, refunds, cancel. 13 tests, rebuilt and hash-checked in CI.", c: "contracts/vault" },
    { i: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M9 12l2 2 4-4", t: "OpenZeppelin regulated token", p: "ERC-3643 / SEP-57: identity registry, verifier, claim issuer, compliance and a country rule.", c: `@${DEPLOYMENT.openzeppelinCommit.slice(0, 7)}` },
    { i: "M7 11a5 5 0 0 1 10 0v1 M12 11v3c0 2-.7 3.9-2 5.5 M15 13.5c0 2.3-.6 4.5-1.8 6.4", t: "Passkey smart accounts", p: "OpenZeppelin smart accounts through Stellar's Smart Account Kit. WebAuthn, secp256r1, one per person.", c: "smart-account-kit" },
    { i: "M3 12h18 M12 3v18 M5 5l14 14", t: "Fee sponsorship", p: "A relay submits passkey-signed calls and pays the fee, with strict rules on what it will pay for.", c: "/api/relay" },
    { i: "M4 4h16v16H4z M4 9h16 M9 20V9", t: "Ed25519 in contracts", p: "The vault verifies the link key's signature on chain, bound to vault, gift and recipient.", c: "ed25519_verify" },
    { i: "M5 12a7 7 0 1 0 14 0 7 7 0 0 0-14 0z M12 8v4l3 2", t: "Events and live reads", p: "Gift created, claimed, refunded, cancelled. This page reads the vault's counters live from testnet.", c: "contract events" },
  ];
  return (
    <section className="white">
      <div className="wrap block">
        <div className="sec-head">
          <span className="eyebrow">Built on Stellar</span>
          <h2>Standard parts,<span className="soft">put together carefully.</span></h2>
          <p className="lede">Ownlet uses the same regulated-token contracts a real issuer would deploy, so pointing it at a real tokenized stock is a configuration change.</p>
        </div>
        <div className="stackgrid">
          {tiles.map((x) => (
            <div className="tile" key={x.t}>{icon(x.i)}<h3 style={{ fontSize: 19 }}>{x.t}</h3><p>{x.p}</p><code>{x.c}</code></div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ FAQ */
export function FAQ() {
  const qa: [string, React.ReactNode][] = [
    ["Is this a real stock?", <>Not yet. {TOKEN.symbol} is a test asset on Stellar testnet with no value, issued with the same OpenZeppelin regulated-token contracts a real issuer would use. Real tokenized US stocks are not on Stellar yet: <a href="https://www.dtcc.com/news/2026/may/27/tokenization-service-to-connect-with-stellar-public-blockchain-as-dtc-advances-multi-chain-strategy">DTCC expects DTC-tokenized assets on Stellar in the first half of 2027</a>.</>],
    ["Do they need crypto or an app?", "No. They open the link in their phone's browser and create a passkey. Ownlet pays every network fee, so they never need XLM."],
    ["What if they live where the stock isn't allowed?", <>The claim is refused on chain and nothing moves. The gift keeps waiting, and returns to you at the end of the claim window. On testnet the blocked countries are {BLOCKED.map(countryName).join(", ")}, mirroring where tokenized US stocks aren&apos;t offered to retail clients today.</>],
    ["What if they never claim it?", "After the date you picked, anyone can trigger the refund, and the vault can only send the shares back to you. A daily job does it automatically. You can also cancel an open gift yourself."],
    ["What if someone else gets the link?", "Whoever holds the link can claim into their own wallet, if the stock allows them. Treat a gift link like cash and send it only to the person. If it leaks, cancel the gift while it's still open."],
    ["Can Ownlet take the gift?", "Not through the vault: it has no admin, upgrade or withdraw function. The stock's issuer keeps the powers a regulated token gives it over every holder; on testnet Ownlet also plays that issuer."],
    ["How do I check any of this?", <>Clone the repo and run <code>npm run verify</code>. It checks the live contracts, confirms the vault code matches the repo, tests the stock&apos;s rules on a public probe gift and confirms every transaction in the evidence. No keys needed.</>],
  ];
  return (
    <section className="wrap block">
      <div className="sec-head">
        <span className="eyebrow">Questions</span>
        <h2>Good questions,<span className="soft">straight answers.</span></h2>
      </div>
      <div className="faq">
        {qa.map(([q, a], k) => (
          <details key={q} open={k === 0}><summary>{q}</summary><div className="a">{a}</div></details>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ final CTA */
export function FinalCTA() {
  return (
    <section className="wrap" style={{ paddingBottom: 96 }}>
      <div className="cta-band">
        <h2>Send your first share<span className="soft">in about a minute.</span></h2>
        <p>Make a passkey wallet, take five free test shares and send a link. Open it on another phone to watch it land.</p>
        <div className="ctas">
          <Link href="/send" className="pill ink">Send a share</Link>
          <Link href="/rules" className="pill soft" style={{ background: "rgba(255,255,255,.55)" }}>See the rules and contracts</Link>
        </div>
      </div>
    </section>
  );
}
