"use client";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { StrKey } from "@stellar/stellar-sdk";
import { C, FAUCET_USDC, MAX_USDC, MIN_USDC, STOCKS, formatShares, formatUsd, short, type Stock } from "@/lib/config";
import { addr, bytes, dropIdForKey, explainDesk, giftIdForKey, i128, isApproved, str, u32, u64 } from "@/lib/chain";
import { NOTE_MAX_BYTES, NOTE_MAX_CHARS, noteBytes } from "@/lib/seal";
import { useWallet } from "@/components/WalletProvider";
import { ChooseWallet, ReadyAccount, Verify, WalletBar, useAction } from "@/components/WalletSteps";
import { GiftCard } from "@/components/GiftCard";
import { TxProof } from "@/components/TxProof";

const WAIT = [1, 7, 30, 90];
const QUICK = [10, 25, 50, 100];
const U = 10_000_000n;

interface Priced extends Stock { price?: number; changePct?: number | null }
interface Prices { source: string; asOf: number; live: boolean; stocks: Priced[] }
type Made =
  | { kind: "link"; link: string; id: number; hash: string; shares: bigint; stock: Stock; note: string; expires: number; usd: number; from: string; forName: string }
  | { kind: "group"; link: string; id: number; hash: string; shares: bigint; per: bigint; people: number; stock: Stock; note: string; expires: number; usd: number; from: string; forName: string }
  | { kind: "address"; to: string; hash: string; shares: bigint; stock: Stock; usd: number; from: string };

/** Dollars typed by the sender -> USDC base units (7 decimals), or null if not a valid amount. */
function toUnits(s: string): bigint | null {
  const t = s.trim().replace(/^\$/, "");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return BigInt(w) * U + BigInt(f.padEnd(2, "0")) * (U / 100n);
}

export default function SendPage() {
  const w = useWallet();
  const pay = useAction();
  const usdc = useAction();
  const [prices, setPrices] = useState<Prices>();
  const [ticker, setTicker] = useState("NVDA");
  const [dollars, setDollars] = useState("25");
  const [mode, setMode] = useState<"link" | "group" | "address">("link");
  const [peopleText, setPeopleText] = useState("5");
  const [to, setTo] = useState("");
  const [toState, setToState] = useState<"idle" | "checking" | "ok" | "unverified" | "invalid" | "self">("idle");
  const [note, setNote] = useState("");
  const [forName, setForName] = useState("");
  const [days, setDays] = useState(7);
  const [made, setMade] = useState<Made>();
  const [qr, setQr] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get("stock")?.toUpperCase();
    if (t && STOCKS.some((s) => s.ticker === t)) setTicker(t);
    if (q.get("usd") && toUnits(q.get("usd")!)) setDollars(q.get("usd")!);
    if (q.get("note")) setNote(q.get("note")!.slice(0, NOTE_MAX_CHARS));
    if (q.get("people")) { setMode("group"); setPeopleText(q.get("people")!); }
    const d = Number(q.get("days"));
    if (WAIT.includes(d)) setDays(d);
    if (q.get("to")) { setMode("address"); setTo(q.get("to")!); }
  }, []);

  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/prices").then((r) => r.json()).then((j) => { if (live && j.success) setPrices(j.data); }).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => { live = false; clearInterval(t); };
  }, []);

  // Check a Stellar address as it is typed: valid, not yourself, verified by the issuer.
  useEffect(() => {
    if (mode !== "address") return;
    const a = to.trim();
    if (!a) return setToState("idle");
    if (!StrKey.isValidEd25519PublicKey(a) && !StrKey.isValidContract(a)) return setToState("invalid");
    if (a === w.id) return setToState("self");
    setToState("checking");
    let live = true;
    isApproved(a).then((ok) => live && setToState(ok ? "ok" : "unverified"));
    return () => { live = false; };
  }, [to, mode, w.id]);

  useEffect(() => {
    if (made && made.kind !== "address") QRCode.toDataURL(made.link, { margin: 1, width: 360, color: { dark: "#121212", light: "#ffffff" } }).then(setQr);
  }, [made]);

  const stock = STOCKS.find((s) => s.ticker === ticker)!;
  const priced = prices?.stocks.find((s) => s.ticker === ticker);
  const units = toUnits(dollars);
  const people = /^\d{1,3}$/.test(peopleText.trim()) ? Number(peopleText.trim()) : NaN;
  const peopleOk = mode !== "group" || (people >= 2 && people <= 500);
  const perPersonOk = mode !== "group" || !peopleOk || (units !== null && units >= BigInt(people) * U);
  const amountOk = units !== null && units >= BigInt(MIN_USDC) * U && units <= BigInt(MAX_USDC) * U;
  const noteOk = noteBytes(note.trim()) <= NOTE_MAX_BYTES;
  const linked = mode !== "address";
  const estShares = useMemo(() => {
    if (!units || !priced?.price) return undefined;
    return (units * U) / BigInt(Math.round(priced.price * 1e7));
  }, [units, priced?.price]);

  const needsVerify = linked; // the shares pass through the sender's wallet into the vault or the drop
  const step = !w.id ? "wallet"
    : w.kind !== "passkey" && (!w.account.exists || !w.account.usdcTrust) ? "account"
    : needsVerify && !w.approved ? "verify"
    : units && w.usdc < units ? "usdc" : "pay";
  const canPay = step === "pay" && amountOk && !!priced?.price && noteOk && peopleOk && perPersonOk && (linked || toState === "ok");

  async function getUsdc() {
    await usdc.run("Sending you test USDC…", async () => {
      const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: w.id }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error);
      await w.refresh();
    });
  }

  async function buy() {
    if (!units) return;
    await pay.run(w.kind === "stellar" ? "Approve in your wallet…" : w.kind === "local" ? "Paying…" : "Approve with your passkey…", async () => {
      try {
        const qr = await fetch("/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker }) });
        const q = await qr.json();
        if (!q.success) throw new Error(q.error);
        const { price, validUntil, signature, usd } = q.data as { price: string; validUntil: number; signature: string; usd: number };
        const sig = Uint8Array.from(signature.match(/../g)!.map((h) => parseInt(h, 16)));
        const shares = (units * U) / BigInt(price);
        const { newLinkKey, callAsWallet, encodeLink } = await import("@/lib/wallet");
        const head = [addr(w.id!), addr(stock.contract), i128(units), i128(BigInt(price)), u64(validUntil), bytes(sig)];
        if (linked) {
          const key = newLinkKey();
          const expires = Math.floor(Date.now() / 1000) + days * 86400;
          // The note is sealed with the link's own key before it goes on chain.
          const sealed = await (await import("@/lib/seal")).sealNote(key.secret, note);
          const { setGiftMeta } = await import("@/lib/giftNames");
          const link = `${location.origin}/g#${encodeLink(key.secret)}`;
          if (mode === "link") {
            const r = await callAsWallet(C.desk, "buy_gift", [...head, bytes(key.pub), u64(expires), str(sealed)]);
            const id = await giftIdForKey(key.pub);
            setGiftMeta(id, { name: forName, note });
            setMade({ kind: "link", link, id, hash: r.hash, shares, stock, note: note.trim(), expires, usd, from: w.id!, forName: forName.trim() });
          } else {
            const r = await callAsWallet(C.desk, "buy_drop", [...head, u32(people), bytes(key.pub), u64(expires), str(sealed)]);
            const id = await dropIdForKey(key.pub);
            setGiftMeta(`d${id}`, { name: forName, note });
            setMade({ kind: "group", link, id, hash: r.hash, shares, per: shares / BigInt(people), people, stock, note: note.trim(), expires, usd, from: w.id!, forName: forName.trim() });
          }
        } else {
          const r = await callAsWallet(C.desk, "buy_send", [...head, addr(to.trim())]);
          setMade({ kind: "address", to: to.trim(), hash: r.hash, shares, stock, usd, from: w.id! });
        }
        await w.refresh();
      } catch (e) {
        throw new Error(explainDesk(e));
      }
    });
  }

  if (made) return <Done made={made} qr={qr} copied={copied} onCopy={async (l) => { await navigator.clipboard.writeText(l); setCopied(true); setTimeout(() => setCopied(false), 1500); }} onAgain={() => { setMade(undefined); setNote(""); setQr(undefined); }} />;

  const asOf = prices ? new Date(prices.asOf * 1000) : undefined;
  return (
    <div className="wrap block-sm">
      <div className="pagehead stack" style={{ paddingBottom: 8 }}>
        <span className="eyebrow">Send a stock</span>
        <h1>What are you giving?</h1>
        <p className="lede">Pick a stock and an amount in dollars. You pay in USDC on Stellar, Ownlet pays the network fee, and the shares go out on chain in one transaction.</p>
      </div>

      <div className="sendgrid">
        <div className="sendform">
          <section className="fsec" aria-labelledby="s1">
            <h2 id="s1"><span className="n">1</span>The stock</h2>
            <div className="stockgrid" role="radiogroup" aria-label="Stock">
              {STOCKS.map((s) => {
                const p = prices?.stocks.find((x) => x.ticker === s.ticker);
                const on = s.ticker === ticker;
                return (
                  <button key={s.ticker} role="radio" aria-checked={on} className={`stock${on ? " on" : ""}`} onClick={() => setTicker(s.ticker)}>
                    <span className="tk">{s.ticker}</span>
                    <span className="co">{s.company}</span>
                    <span className="px num">{p?.price ? formatUsd(p.price) : "…"}</span>
                    {p?.changePct != null ? <span className={`ch num ${p.changePct < 0 ? "dn" : "up"}`}>{p.changePct > 0 ? "+" : ""}{p.changePct.toFixed(2)}%</span> : <span className="ch" />}
                  </button>
                );
              })}
            </div>
            <p className="hint">
              {prices ? <>Prices from {prices.source}{prices.live ? "" : " (saved close)"}, trading session of {asOf!.toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "America/New_York" })}. Each is a regulated test token on Stellar testnet with no value; the price is the real stock&apos;s.</> : "Loading prices…"}
            </p>
          </section>

          <section className="fsec" aria-labelledby="s2">
            <h2 id="s2"><span className="n">2</span>How much</h2>
            <div className="amtrow">
              <label className="amt">
                <span aria-hidden>$</span>
                <input aria-label="Amount in dollars" inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} />
              </label>
              <div className="quick" role="group" aria-label="Quick amounts">
                {QUICK.map((q) => <button key={q} aria-pressed={dollars === String(q)} onClick={() => setDollars(String(q))}>${q}</button>)}
              </div>
            </div>
            {!amountOk && dollars ? <p className="err">Pick an amount between ${MIN_USDC} and ${MAX_USDC.toLocaleString()}.</p> : (
              <p className="hint">Paid in USDC from your wallet. {estShares !== undefined ? <>That buys about <b className="num">{formatShares(estShares)}</b> {stock.symbol} at today&apos;s price.</> : null}</p>
            )}
          </section>

          <section className="fsec" aria-labelledby="s3">
            <h2 id="s3"><span className="n">3</span>How they get it</h2>
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={mode === "link"} onClick={() => setMode("link")}>A gift link</button>
              <button role="tab" aria-selected={mode === "group"} onClick={() => setMode("group")}>A group link</button>
              <button role="tab" aria-selected={mode === "address"} onClick={() => setMode("address")}>A Stellar address</button>
            </div>
            {mode === "group" ? (
              <div className="stack" style={{ gap: 8 }}>
                <div className="amtrow">
                  <label className="amt people">
                    <input aria-label="How many people" inputMode="numeric" value={peopleText} onChange={(e) => setPeopleText(e.target.value)} />
                    <span aria-hidden>people</span>
                  </label>
                  <div className="quick" role="group" aria-label="Group size">
                    {[3, 5, 10, 25].map((q) => <button key={q} aria-pressed={peopleText === String(q)} onClick={() => setPeopleText(String(q))}>{q}</button>)}
                  </div>
                </div>
                <input aria-label="Who it's for" placeholder="Who it's for, like “the design team” (only you see this)" value={forName} maxLength={60} onChange={(e) => setForName(e.target.value)} />
                {!peopleOk ? <p className="err">A group link is for 2 to 500 people.</p>
                  : !perPersonOk ? <p className="err">That&apos;s under $1 each. Raise the amount to at least {formatUsd(people)}, or pick fewer people.</p>
                  : <p className="hint">One link for the whole group, shared in a chat or an email. The amount is split evenly: each person claims {units && estShares !== undefined ? <>about <b className="num">{formatShares(estShares / BigInt(people))}</b> {stock.symbol} ({formatUsd(Number(units) / 1e7 / people)})</> : "one share"}, once per wallet, and the stock&apos;s rules check each of them. Whatever nobody claims comes back to you.</p>}
              </div>
            ) : mode === "link" ? (
              <div className="stack" style={{ gap: 8 }}>
              <input aria-label="Who it's for" placeholder="Who it's for (only you see this)" value={forName} maxLength={60} onChange={(e) => setForName(e.target.value)} />
              <p className="hint">You get a link to send by message, email or QR code. They open it, make a wallet in one click (or connect theirs), and the share is theirs. Whoever holds the link can open it, so send it to them alone. Once they claim it, your gift list shows the wallet it went to.</p>
              </div>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                <input aria-label="Stellar address" className="mono" placeholder="G… or C… address" value={to} onChange={(e) => setTo(e.target.value)} spellCheck={false} autoComplete="off" />
                <p className={`hint ${toState === "ok" ? "okt" : toState === "idle" || toState === "checking" ? "" : "errt"}`}>
                  {toState === "idle" && "Shares go straight to this address on chain. It must be verified by the stock's issuer."}
                  {toState === "checking" && "Checking with the issuer's registry…"}
                  {toState === "ok" && "Verified by the issuer. The country rule is still checked when the shares move."}
                  {toState === "unverified" && "This address isn't verified by the issuer, so the stock can't go to it. Send a gift link instead: they verify when they open it."}
                  {toState === "invalid" && "That isn't a Stellar address."}
                  {toState === "self" && "That's your own wallet."}
                </p>
              </div>
            )}
          </section>

          {linked ? (
            <>
              <section className="fsec" aria-labelledby="s4">
                <h2 id="s4"><span className="n">4</span>A note</h2>
                <textarea aria-label="Note for them" maxLength={NOTE_MAX_CHARS} value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === "group" ? "Thanks for a great year, team." : "Happy birthday. Your first share."} />
                {noteOk ? <p className="hint">Optional, up to {NOTE_MAX_CHARS} characters. It&apos;s sealed with the link&apos;s key before it goes on chain, so only someone holding the link can read it.</p>
                  : <p className="err">The note is too long. Shorten it a little.</p>}
              </section>
              <section className="fsec" aria-labelledby="s5">
                <h2 id="s5"><span className="n">5</span>How long it waits</h2>
                <div className="tabs" role="radiogroup" aria-label="How long the gift waits">
                  {WAIT.map((d) => <button key={d} role="radio" aria-checked={days === d} aria-selected={days === d} onClick={() => setDays(d)}>{d === 1 ? "1 day" : `${d} days`}</button>)}
                </div>
                <p className="hint">{mode === "group" ? "When the time is up, whatever nobody claimed goes back to your wallet. You can also close it early." : "If nobody opens it in time, the shares go back to your wallet. You can also cancel it before then."}</p>
              </section>
            </>
          ) : null}

          <section className="fsec" aria-labelledby="s6">
            <h2 id="s6"><span className="n">{linked ? 6 : 4}</span>{step === "pay" ? "Send it" : "Get ready to send"}</h2>
            {w.id ? <WalletBar /> : null}
            {step === "wallet" ? <ChooseWallet purpose="Pay with USDC from a Stellar wallet. Make one here in a click, or connect yours." /> : null}
            {step === "account" ? <ReadyAccount /> : null}
            {step === "verify" ? <Verify intro="The shares pass through your wallet into the gift, so the stock's issuer needs to know where you live." /> : null}
            {step === "usdc" ? (
              <div className="stack">
                <p>Fund this wallet: it holds <b className="num">{formatUsd(w.usdc)}</b> in USDC and this gift needs <b className="num">{units ? formatUsd(units) : ""}</b>. Send USDC on Stellar to the address above from any wallet or exchange that supports Stellar USDC.</p>
                <p>On testnet, Ownlet can send you {FAUCET_USDC.toString()} test USDC (Circle&apos;s testnet USDC, no value).</p>
                <div className="actions">
                  <button className="btn" disabled={!!usdc.busy} onClick={getUsdc}>{usdc.busy ?? `Get ${FAUCET_USDC} test USDC`}</button>
                  <button className="linkish" onClick={() => w.refresh()}>I&apos;ve sent USDC: check again</button>
                </div>
                {usdc.error ? <p className="err" role="alert">{usdc.error}</p> : null}
              </div>
            ) : null}
            {step === "pay" ? (
              <div className="stack">
                <button className="btn full big" disabled={!canPay || !!pay.busy} onClick={buy}>
                  {pay.busy ?? (mode === "link" ? `Pay ${units ? formatUsd(units) : ""} and make the link` : mode === "group" ? `Pay ${units ? formatUsd(units) : ""} and make the group link` : `Pay ${units ? formatUsd(units) : ""} and send`)}
                </button>
                <p className="hint">Your wallet holds <span className="num">{formatUsd(w.usdc)}</span> in USDC. {w.kind === "stellar" ? "You approve once in your wallet; t" : w.kind === "local" ? "T" : "You approve once with your passkey; t"}he price is fixed for 3 minutes, and Ownlet pays the network fee.{w.kind === "stellar" ? " Your wallet may show a fee on its confirm screen: Ownlet pays it with a fee-bump, so your XLM doesn't move." : ""}</p>
                {pay.error ? <p className="err" role="alert">{pay.error}</p> : null}
              </div>
            ) : null}
          </section>
        </div>

        <aside className="sendside" aria-label="What they will get">
          <GiftCard
            kind={mode === "link" ? "A gift of shares" : mode === "group" ? `A group gift · ${peopleOk ? people : "…"} people` : "Shares, sent on chain"}
            amount={estShares !== undefined ? formatShares(mode === "group" && peopleOk ? estShares / BigInt(people) : estShares) : "…"}
            symbol={`${stock.symbol} shares${mode === "group" ? " each" : ""} · ${stock.company}`}
            note={linked && note.trim() ? note.trim() : undefined}
            state={{ text: "Preview", tone: "plain" }}
            rows={[
              ["You pay", units && amountOk ? `${formatUsd(units)} in USDC` : "…"],
              ["Price", priced?.price ? `${formatUsd(priced.price)} a share` : "…"],
              ["Network fee", <span key="f" className="chip vi">Paid by Ownlet</span>],
              linked ? ["If unclaimed", `back to you after ${days === 1 ? "1 day" : `${days} days`}`] : ["Goes to", toState === "ok" ? short(to.trim(), 5) : "a verified address"],
            ]}
          />
          <p className="hint" style={{ marginTop: 12 }}>The share count uses today&apos;s price. The desk contract checks the issuer&apos;s signed price on chain when you pay, and the stock&apos;s own rules check who receives it.</p>
        </aside>
      </div>
    </div>
  );
}

function Done({ made, qr, copied, onCopy, onAgain }: { made: Made; qr?: string; copied: boolean; onCopy: (l: string) => void; onAgain: () => void }) {
  const linked = made.kind !== "address";
  const head = made.kind === "link" ? <>Your gift is ready<span className="soft">send them the link.</span></>
    : made.kind === "group" ? <>Your group gift is ready<span className="soft">share the link with all {made.people}.</span></>
    : <>Sent<span className="soft">on chain.</span></>;
  return (
    <div className="wrap narrow block-sm stack-lg">
      <div className="pagehead stack" style={{ paddingBottom: 0 }}>
        <span className="eyebrow">{made.kind === "link" ? `Gift #${made.id}` : made.kind === "group" ? `Group gift #${made.id}` : "Delivered"}</span>
        <h1>{head}</h1>
      </div>
      <GiftCard
        arrive
        kind={made.kind === "link" ? "A gift of shares" : made.kind === "group" ? `A group gift · ${made.people} people` : "Shares, sent on chain"}
        amount={formatShares(made.kind === "group" ? made.per : made.shares)}
        symbol={`${made.stock.symbol} shares${made.kind === "group" ? " each" : ""} · ${made.stock.company}`}
        note={linked && made.note ? made.note : undefined}
        state={linked ? { text: made.kind === "group" ? `0 of ${made.people} claimed` : "Waiting for them", tone: "vi" } : { text: "Delivered", tone: "ok" }}
        rows={linked
          ? [...(made.forName ? [["For", made.forName] as [string, string]] : []), ["Bought at", `${formatUsd(made.usd)} a share`], ["They can open it until", new Date(made.expires * 1000).toLocaleDateString(undefined, { dateStyle: "long" })], [made.kind === "group" ? "Unclaimed shares" : "If unopened", "come back to you"]]
          : [["Bought at", `${formatUsd(made.usd)} a share`], ["Sent to", short(made.to, 6)], ["Network fee", "paid by Ownlet"]]}
      />
      {linked ? (
        <div className="panel stack">
          <h3>{made.kind === "group" ? "The group link" : "The gift link"}</h3>
          <p className="muted small">{made.kind === "group"
            ? `Share it where the group is: anyone holding it can claim one share per wallet, until all ${made.people} are gone. The part after the # is the key, and browsers never send it to a server.`
            : "Anyone with the link can open the gift, so send it only to them. The part after the # is the key, and browsers never send it to a server."}{made.note ? " Your note is sealed with that key: on chain it's unreadable." : ""}</p>
          <input readOnly value={made.link} onFocus={(e) => e.target.select()} aria-label="Gift link" className="mono" />
          <p className="small muted">{made.kind === "group" ? <><a href="/wallet">Your gift list</a> shows how many have claimed.</> : <>Once someone opens it, <a href="/wallet">your gift list</a> shows the wallet it went to.</>}</p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button className="btn lime" onClick={() => onCopy(made.link)}>{copied ? "Copied" : "Copy link"}</button>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <button className="btn quiet" onClick={() => navigator.share({ title: "A gift of shares", text: made.kind === "group" ? `A ${made.stock.company} share for each of you. Open this link to claim yours:` : `I sent you ${made.stock.company} shares. Open this link to claim them:`, url: made.link }).catch(() => {})}>Share</button>
            ) : null}
          </div>
          {qr ? <img src={qr} alt="QR code of the gift link" width={168} height={168} style={{ borderRadius: 12, border: "1px solid var(--line)" }} /> : null}
        </div>
      ) : (
        <div className="panel stack">
          <p>The shares are in that wallet now. The stock&apos;s own rules checked the recipient before they moved.</p>
        </div>
      )}
      <TxProof hash={made.hash} me={made.from} title="Proof, read back from Stellar" />
      <button className="btn quiet" onClick={onAgain}>Send another</button>
    </div>
  );
}
