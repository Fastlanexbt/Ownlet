"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { C, NETWORK, STOCKS, contractUrl, short, formatShares, formatUsd, parseShares, tokenLabel, type Stock } from "@/lib/config";
import { StrKey } from "@stellar/stellar-sdk";
import { Drop, Gift, addr, dropsOf, explainDrop, getDrop, getGift, giftsOf, i128, isApproved, u32 } from "@/lib/chain";
import type { GiftMeta } from "@/lib/giftNames";
import { TxLink } from "@/components/WalletSteps";
import { useWallet } from "@/components/WalletProvider";
import { ChooseWallet, ReadyAccount, Verify, useAction } from "@/components/WalletSteps";

const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { dateStyle: "medium" });

export default function WalletPage() {
  const w = useWallet();
  const [gifts, setGifts] = useState<Gift[]>();
  const act = useAction();
  const [copied, setCopied] = useState(false);
  const [prices, setPrices] = useState<Record<string, number>>({});
  useEffect(() => {
    fetch("/api/prices").then((r) => r.json()).then((j) => {
      if (j.success) setPrices(Object.fromEntries(j.data.stocks.map((x: { ticker: string; price: number }) => [x.ticker, x.price])));
    }).catch(() => {});
  }, []);

  const [meta, setMeta] = useState<Record<string, GiftMeta>>({});
  const [drops, setDrops] = useState<Drop[]>([]);
  const load = useCallback(async () => {
    if (!w.id) return setGifts(undefined);
    const [ids, dids] = await Promise.all([giftsOf(w.id), dropsOf(w.id).catch(() => [] as number[])]);
    const [list, dlist] = await Promise.all([Promise.all(ids.reverse().map((i) => getGift(i))), Promise.all(dids.reverse().map((i) => getDrop(i)))]);
    const { giftMeta } = await import("@/lib/giftNames");
    setMeta(Object.fromEntries([...list.map((g) => [String(g.id), giftMeta(g.id)]), ...dlist.map((d) => [`d${d.id}`, giftMeta(`d${d.id}`)])]));
    setGifts(list);
    setDrops(dlist);
  }, [w.id]);
  /** The note as this browser knows it: sealed notes are only readable here if this browser sent them. */
  const noteText = (key: string, onChain: string) => {
    if (!onChain) return "";
    if (!onChain.startsWith("s1.")) return ` · “${onChain.slice(0, 40)}”`;
    const m = meta[key]?.note;
    return m ? ` · “${m.slice(0, 40)}” (sealed)` : " · sealed note";
  };
  async function closeDrop(d: Drop) {
    await act.run(`close-d${d.id}`, async () => {
      const { callAsWallet } = await import("@/lib/wallet");
      try { await callAsWallet(C.drops, "close", [u32(d.id)]); } catch (e) { throw new Error(explainDrop(e)); }
      await Promise.all([load(), w.refresh()]);
    });
  }
  async function refundDrop(d: Drop) {
    await act.run(`refund-d${d.id}`, async () => {
      const { callSponsored } = await import("@/lib/wallet");
      try { await callSponsored(C.drops, "refund", [u32(d.id)]); } catch (e) { throw new Error(explainDrop(e)); }
      await Promise.all([load(), w.refresh()]);
    });
  }
  useEffect(() => { void load(); }, [load]);

  async function cancel(g: Gift) {
    await act.run(`cancel-${g.id}`, async () => {
      const { callAsWallet } = await import("@/lib/wallet");
      await callAsWallet(C.vault, "cancel", [u32(g.id)]);
      await Promise.all([load(), w.refresh()]);
    });
  }
  async function refund(g: Gift) {
    await act.run(`refund-${g.id}`, async () => {
      const { callSponsored } = await import("@/lib/wallet");
      await callSponsored(C.vault, "refund", [u32(g.id)]);
      await Promise.all([load(), w.refresh()]);
    });
  }

  if (!w.ready) return <div className="wrap narrow block-sm"><p className="muted" style={{ paddingTop: 40 }}>Loading your wallet…</p></div>;
  if (!w.id)
    return (
      <div className="wrap narrow block-sm">
        <div className="pagehead stack">
          <span className="eyebrow">Wallet</span>
          <h1>Your wallet<span className="soft">make one or connect yours.</span></h1>
        </div>
        <div className="panel"><ChooseWallet purpose="Make a wallet in this browser, or connect the Stellar wallet you send from or received shares in." /></div>
      </div>
    );

  const now = Date.now() / 1000;
  const held = STOCKS.filter((s) => (w.holdings[s.contract] ?? 0n) > 0n);
  return (
    <div className="wrap narrow block-sm stack-lg">
      <div className="glow" style={{ marginTop: 28 }}>
      <div className="giftcard stack">
        <div className="top"><span className="kind">Your wallet</span>{w.approved ? <span className="chip ok">Verified by the issuer</span> : <span className="chip">Not verified yet</span>}</div>
        <p className="amount num" style={{ margin: "8px 0 0" }}>{formatUsd(held.reduce((t, s) => t + (Number(w.holdings[s.contract]) / 1e7) * (prices[s.ticker] ?? 0), 0))}</p>
        <p className="what">in stocks, at today&apos;s prices · plus <span className="num">{formatUsd(w.usdc)}</span> USDC</p>
        <p className="muted small">Everything sits in your own wallet. Ownlet&apos;s vault, desk and relay can&apos;t move it.</p>
        <div className="row" style={{ alignItems: "center" }}>
          <code className="mono" style={{ flex: 3 }}>{w.id}</code>
          <button className="btn quiet" style={{ flex: 1 }} onClick={async () => { await navigator.clipboard.writeText(w.id!); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <p className="small"><a href={w.kind !== "passkey" ? `${NETWORK.explorer}/account/${w.id}` : contractUrl(w.id)} target="_blank" rel="noreferrer">See this wallet on the explorer</a> · {w.kind === "local" ? "Wallet in this browser" : w.kind === "stellar" ? "Stellar wallet" : "Passkey wallet on this device"}</p>
      </div>
      </div>

      <div className="panel stack">
        <h3>Your stocks</h3>
        {held.length === 0 ? (
          <p className="muted">No shares yet. Open a gift someone sent you, or <Link href="/send">send one</Link> to see how it works.</p>
        ) : (
          <ul className="gifts">
            {held.map((s) => <Holding key={s.contract} stock={s} amount={w.holdings[s.contract]} price={prices[s.ticker]} />)}
          </ul>
        )}
      </div>

      {w.kind === "local" ? <BackupKey /> : null}

      {w.kind !== "passkey" && !w.account.exists ? <div className="panel"><ReadyAccount needUsdc={false} /></div> : !w.approved ? <div className="panel"><h3 style={{ marginBottom: 10 }}>Get verified</h3><Verify /></div> : null}

      <div className="panel stack">
        <h3>Gifts you sent</h3>
        {drops.length ? (
          <ul className="gifts" aria-label="Group gifts you sent">
            {drops.map((d) => {
              const expired = d.status === "Open" && now >= d.expiresAt;
              const m = meta[`d${d.id}`];
              return (
                <li key={`d${d.id}`}>
                  <div>
                    <b className="num">{formatShares(d.perClaim)} {tokenLabel(d.token)} each</b> <span className="muted small">group #{d.id}{m?.name ? ` · for ${m.name}` : ""}{noteText(`d${d.id}`, d.note)}</span>
                    <div className="small muted">
                      {d.claimed} of {d.slots} claimed · {d.status === "Done" ? `all claimed ${day(d.closedAt)}`
                        : d.status === "Closed" ? `closed ${day(d.closedAt)}, the rest came back to you`
                        : d.status === "Refunded" ? `ended ${day(d.closedAt)}, the rest came back to you`
                        : expired ? `expired ${day(d.expiresAt)}` : `open until ${day(d.expiresAt)}`}
                    </div>
                    <div className="slots" style={{ margin: "8px 0 0", maxWidth: 260 }}><span style={{ width: `${(d.claimed / d.slots) * 100}%` }} /></div>
                  </div>
                  {d.status === "Open" ? (
                    expired
                      ? <button className="btn quiet" disabled={!!act.busy} onClick={() => refundDrop(d)}>{act.busy === `refund-d${d.id}` ? "Returning…" : "Take the rest back"}</button>
                      : <button className="btn quiet" disabled={!!act.busy} onClick={() => closeDrop(d)}>{act.busy === `close-d${d.id}` ? "Closing…" : "Close"}</button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {!gifts ? <p className="muted">Loading…</p> : gifts.length === 0 && drops.length === 0 ? (
          <p className="muted">None yet. <Link href="/send">Send a stock</Link>.</p>
        ) : (
          <ul className="gifts">
            {gifts.map((g) => {
              const expired = g.status === "Open" && now >= g.expiresAt;
              return (
                <li key={g.id}>
                  <div>
                    <b className="num">{formatShares(g.amount)} {tokenLabel(g.token)}</b> <span className="muted small">#{g.id}{meta[String(g.id)]?.name ? ` · for ${meta[String(g.id)].name}` : ""}{noteText(String(g.id), g.note)}</span>
                    <div className="small muted">
                      {g.status === "Claimed" ? <>Claimed {day(g.closedAt)} by <a className="mono" href={`${NETWORK.explorer}/${g.recipient?.startsWith("C") ? "contract" : "account"}/${g.recipient}`} target="_blank" rel="noreferrer">{short(g.recipient ?? "", 5)}</a>{g.recipient === w.id ? " (you)" : ""}</>
                        : g.status === "Refunded" ? `Returned to you ${day(g.closedAt)}`
                        : g.status === "Cancelled" ? `Cancelled ${day(g.closedAt)}`
                        : expired ? `Expired ${day(g.expiresAt)}` : `Waiting until ${day(g.expiresAt)}`}
                    </div>
                  </div>
                  {g.status === "Open" ? (
                    expired
                      ? <button className="btn quiet" disabled={!!act.busy} onClick={() => refund(g)}>{act.busy === `refund-${g.id}` ? "Returning…" : "Take it back"}</button>
                      : <button className="btn quiet" disabled={!!act.busy} onClick={() => cancel(g)}>{act.busy === `cancel-${g.id}` ? "Cancelling…" : "Cancel"}</button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {act.error ? <p className="err" role="alert">{act.error}</p> : null}
        <p className="small muted">Each link was shown once, when you made the gift. Ownlet never stores link keys, so a lost link can&apos;t be shown again; cancel the gift and send a new one.</p>
      </div>

      <button className="btn quiet" onClick={() => w.signOut()}>{w.kind === "stellar" ? "Disconnect this wallet" : w.kind === "local" ? "Remove this wallet from this browser" : "Sign out on this device"}</button>
    </div>
  );
}

/** One stock the wallet holds, with a way to send some of it to another verified address. */
function Holding({ stock, amount, price }: { stock: Stock; amount: bigint; price?: number }) {
  const w = useWallet();
  const act = useAction();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [qty, setQty] = useState("");
  const [done, setDone] = useState<string>();
  async function send() {
    await act.run("Sending…", async () => {
      const a = to.trim();
      if (!StrKey.isValidEd25519PublicKey(a) && !StrKey.isValidContract(a)) throw new Error("That isn't a Stellar address.");
      if (a === w.id) throw new Error("That's your own wallet.");
      const raw = parseShares(qty);
      if (raw <= 0n || raw > amount) throw new Error(`You can send up to ${formatShares(amount)}.`);
      if (!(await isApproved(a))) throw new Error("That address isn't verified by the issuer, so the stock can't go to it.");
      const { callAsWallet } = await import("@/lib/wallet");
      const r = await callAsWallet(stock.contract, "transfer", [addr(w.id!), addr(a), i128(raw)]);
      setDone(r.hash);
      setOpen(false);
      await w.refresh();
    });
  }
  return (
    <li style={{ flexWrap: "wrap" }}>
      <div>
        <b className="num">{formatShares(amount)} {stock.symbol}</b> <span className="muted small">{stock.company}</span>
        <div className="small muted">{price ? <>about <span className="num">{formatUsd((Number(amount) / 1e7) * price)}</span> at <span className="num">{formatUsd(price)}</span> a share</> : "\u00a0"}</div>
        {done ? <div><TxLink hash={done} label="Sent" /></div> : null}
      </div>
      <button className="btn quiet" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Send"}</button>
      {open ? (
        <div className="stack" style={{ flexBasis: "100%", gap: 8, marginTop: 6 }}>
          <input className="mono" aria-label="Send to address" placeholder="G… or C… address (verified by the issuer)" value={to} onChange={(e) => setTo(e.target.value)} spellCheck={false} />
          <div className="row">
            <input className="num" aria-label="Shares to send" inputMode="decimal" placeholder={`Shares, up to ${formatShares(amount)}`} value={qty} onChange={(e) => setQty(e.target.value)} />
            <button className="btn" disabled={!!act.busy} onClick={send}>{act.busy ?? "Send on chain"}</button>
          </div>
          <p className="hint">Ownlet pays the network fee. The stock&apos;s rules check the recipient as the shares move.</p>
          {act.error ? <p className="err" role="alert">{act.error}</p> : null}
        </div>
      ) : null}
    </li>
  );
}

/** Show the secret key of the wallet made in this browser, so it can be saved or moved to another wallet. */
function BackupKey() {
  const [shown, setShown] = useState<string>();
  return (
    <div className="panel stack">
      <h3>Keep this wallet</h3>
      <p className="muted small">This wallet lives in this browser. To keep it if you clear your browser, or to open it in Freighter, LOBSTR or any Stellar wallet, save its secret key somewhere private. Anyone with the key controls the wallet.</p>
      {shown ? <code className="mono" style={{ wordBreak: "break-all", background: "var(--field)", padding: 12, borderRadius: 12 }}>{shown}</code> : null}
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn quiet" onClick={async () => { const { localSecret } = await import("@/lib/localWallet"); setShown(shown ? undefined : localSecret()); }}>{shown ? "Hide the key" : "Show the secret key"}</button>
        {shown ? <button className="btn quiet" onClick={() => navigator.clipboard.writeText(shown)}>Copy it</button> : null}
      </div>
      <DeleteLocal />
    </div>
  );
}

/** Remove the browser wallet's key for good, after a clear warning. */
function DeleteLocal() {
  const w = useWallet();
  const [ask, setAsk] = useState(false);
  if (!ask) return <button className="linkish small" style={{ color: "var(--refuse)" }} onClick={() => setAsk(true)}>Delete this wallet from this browser</button>;
  return (
    <div className="note refused stack" role="alert">
      <p><b>Delete the wallet from this browser?</b> Without its secret key saved elsewhere, its USDC and shares can&apos;t be reached again by anyone.</p>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn quiet" onClick={() => setAsk(false)}>Keep it</button>
        <button className="btn" style={{ background: "var(--refuse)" }} onClick={() => w.deleteLocal()}>Delete it</button>
      </div>
    </div>
  );
}
