"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { C, TOKEN, contractUrl, formatShares, tokenLabel } from "@/lib/config";
import { Gift, getGift, giftsOf, u32 } from "@/lib/chain";
import { useWallet } from "@/components/WalletProvider";
import { CreateWallet, Verify, useAction } from "@/components/WalletSteps";

const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { dateStyle: "medium" });

export default function WalletPage() {
  const w = useWallet();
  const [gifts, setGifts] = useState<Gift[]>();
  const act = useAction();
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!w.id) return setGifts(undefined);
    const ids = await giftsOf(w.id);
    setGifts((await Promise.all(ids.reverse().map((i) => getGift(i)))));
  }, [w.id]);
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
          <h1>Your wallet<span className="soft">opens with your passkey.</span></h1>
        </div>
        <div className="panel"><CreateWallet purpose="Your passkey wallet holds the shares you own and the gifts you send." /></div>
      </div>
    );

  const now = Date.now() / 1000;
  return (
    <div className="wrap narrow block-sm stack-lg">
      <div className="glow" style={{ marginTop: 28 }}>
      <div className="giftcard stack">
        <div className="top"><span className="kind">Your balance</span>{w.approved ? <span className="chip ok">Verified by the issuer</span> : <span className="chip">Not verified yet</span>}</div>
        <p className="amount num" style={{ margin: "8px 0 0" }}>{formatShares(w.balance)}</p>
        <p className="what">{TOKEN.symbol} shares</p>
        <p className="muted small">The shares sit in your own passkey wallet. Ownlet&apos;s vault and relay can&apos;t move them.</p>
        <div className="row" style={{ alignItems: "center" }}>
          <code className="mono" style={{ flex: 3 }}>{w.id}</code>
          <button className="btn quiet" style={{ flex: 1 }} onClick={async () => { await navigator.clipboard.writeText(w.id!); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <p className="small"><a href={contractUrl(w.id)} target="_blank" rel="noreferrer">See this wallet on the explorer</a></p>
      </div>
      </div>

      {!w.approved ? <div className="panel"><h3 style={{ marginBottom: 10 }}>Get verified</h3><Verify /></div> : null}

      <div className="panel stack">
        <h3>Gifts you sent</h3>
        {!gifts ? <p className="muted">Loading…</p> : gifts.length === 0 ? (
          <p className="muted">None yet. <Link href="/send">Send a share</Link>.</p>
        ) : (
          <ul className="gifts">
            {gifts.map((g) => {
              const expired = g.status === "Open" && now >= g.expiresAt;
              return (
                <li key={g.id}>
                  <div>
                    <b className="num">{formatShares(g.amount)} {tokenLabel(g.token)}</b> <span className="muted small">#{g.id}{g.note ? ` · “${g.note.slice(0, 40)}”` : ""}</span>
                    <div className="small muted">
                      {g.status === "Claimed" ? `Claimed ${day(g.closedAt)}`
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

      <button className="btn quiet" onClick={() => w.signOut()}>Sign out on this device</button>
    </div>
  );
}
