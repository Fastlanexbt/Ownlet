"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { C, TOKEN, formatShares, short } from "@/lib/config";
import { tokenLabel } from "@/lib/config";
import { ChainError, Gift, addr, bytes, claimMessage, getGift, giftIdForKey, u32 } from "@/lib/chain";
import { useWallet } from "@/components/WalletProvider";
import { CreateWallet, TxLink, Verify, useAction } from "@/components/WalletSteps";
import { Certificate } from "@/components/Certificate";

type Load = { state: "loading" } | { state: "bad" } | { state: "ok"; gift: Gift; secret: Uint8Array };

const day = (t: number) => new Date(t * 1000).toLocaleDateString(undefined, { dateStyle: "long" });

export default function GiftPage() {
  const w = useWallet();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [claimed, setClaimed] = useState<{ hash: string; seconds: number }>();
  const [refusal, setRefusal] = useState<string>();
  const opened = useRef(Date.now());
  const claim = useAction();
  const back = useAction();

  const read = useCallback(async () => {
    const { decodeLink, linkPub } = await import("@/lib/wallet");
    const secret = decodeLink(location.hash.slice(1));
    if (!secret) return setLoad({ state: "bad" });
    try {
      const id = await giftIdForKey(linkPub(secret));
      setLoad({ state: "ok", gift: await getGift(id), secret });
    } catch {
      setLoad({ state: "bad" });
    }
  }, []);
  useEffect(() => { void read(); }, [read]);

  async function doClaim() {
    if (load.state !== "ok" || !w.id) return;
    setRefusal(undefined);
    const g = load.gift;
    await claim.run("Approve with your passkey…", async () => {
      const { signWithLink, callAsWallet } = await import("@/lib/wallet");
      const sig = signWithLink(load.secret, await claimMessage(g.id, w.id!));
      try {
        const r = await callAsWallet(C.vault, "claim", [u32(g.id), addr(w.id!), bytes(sig)]);
        setClaimed({ hash: r.hash, seconds: Math.round((Date.now() - opened.current) / 1000) });
        await w.refresh();
        await read();
      } catch (e) {
        if (e instanceof ChainError && (e.code === "Error(Contract, #387)" || e.code === "Error(Contract, #321)")) {
          setRefusal(e.message);
          return;
        }
        throw e;
      }
    });
  }

  async function returnIt() {
    if (load.state !== "ok") return;
    await back.run("Returning…", async () => {
      const { callSponsored } = await import("@/lib/wallet");
      await callSponsored(C.vault, "refund", [u32(load.gift.id)]);
      await read();
    });
  }

  if (load.state === "loading") return <div className="wrap" style={{ padding: "60px 20px" }}><p className="muted">Opening your gift…</p></div>;
  if (load.state === "bad")
    return (
      <div className="wrap stack" style={{ padding: "40px 20px" }}>
        <h1>This link doesn&apos;t open a gift</h1>
        <p className="lede">It may be cut off. Ask the sender to send the whole link again, including everything after the #.</p>
      </div>
    );

  const g = load.gift;
  const now = Date.now() / 1000;
  const expired = g.status === "Open" && now >= g.expiresAt;
  const mine = g.status === "Claimed" && g.recipient === w.id;
  const state =
    g.status === "Claimed" ? { text: mine ? "Yours" : "Claimed", tone: "ok" as const }
    : g.status === "Refunded" ? { text: "Returned to the sender", tone: "plain" as const }
    : g.status === "Cancelled" ? { text: "Cancelled by the sender", tone: "plain" as const }
    : expired ? { text: "Expired", tone: "plain" as const }
    : refusal ? { text: "Refused by the stock's rules, still waiting", tone: "refuse" as const }
    : { text: "Waiting for you", tone: "plain" as const };

  const rows: [string, React.ReactNode][] = [
    ["From", <span key="f" className="mono" title={g.sender}>{short(g.sender, 5)}</span>],
    g.status === "Claimed"
      ? ["Owner", <span key="o" className="mono" title={g.recipient}>{short(g.recipient ?? "", 5)}</span>]
      : ["Claim by", day(g.expiresAt)],
    ["Gift", `#${g.id}`],
  ];

  const step = !w.id ? 1 : !w.approved ? 2 : 3;

  return (
    <div className="wrap stack-lg" style={{ paddingTop: 20, paddingBottom: 40 }}>
      <Certificate kind={g.token === C.token ? "A gift of shares" : "A test gift"} amount={formatShares(g.amount)} symbol={tokenLabel(g.token)} name={TOKEN.name} note={g.note || undefined} rows={rows} state={state} arrive />

      {g.status === "Claimed" ? (
        <div className="stack">
          <h2>{mine ? "The share is yours" : "This gift was already claimed"}</h2>
          {mine ? (
            <>
              <p className="lede">It sits in your passkey wallet. You never needed crypto or paid a fee.</p>
              {claimed ? <p className="note okline">From opening the link to owning the share: <b className="num">{claimed.seconds} s</b>. <TxLink hash={claimed.hash} label="Delivered" /></p> : null}
              <p><Link href="/wallet">See your wallet</Link> · <Link href="/send">Send a share to someone</Link></p>
            </>
          ) : <p className="muted">Each gift link works once.</p>}
        </div>
      ) : g.status !== "Open" ? (
        <p className="lede">This gift is no longer waiting. {g.status === "Refunded" ? "Nobody claimed it in time, so it went back to the sender." : "The sender took it back."}</p>
      ) : expired ? (
        <div className="stack">
          <p className="lede">The claim window ended on {day(g.expiresAt)}. The share goes back to the sender; anyone can trigger that.</p>
          <button className="btn quiet" disabled={!!back.busy} onClick={returnIt}>{back.busy ?? "Return it to the sender"}</button>
          {back.error ? <p className="err">{back.error}</p> : null}
        </div>
      ) : (
        <div className="stack-lg">
          <div className="stack">
            <h1>Someone sent you a share</h1>
            <p className="lede">Claim it in three steps. You don&apos;t need crypto or an app, and you pay nothing.</p>
          </div>
          <ol className="steps">
            <li className={step > 1 ? "done" : "now"}>
              <h3>Make your wallet</h3>
              {step === 1 ? <CreateWallet purpose="A passkey wallet on this phone will hold the share." /> : <p className="muted small mono">{w.id}</p>}
            </li>
            <li className={step > 2 ? "done" : step === 2 ? "now" : "later"}>
              <h3>Get verified</h3>
              {step === 2 ? <Verify intro="The stock's issuer only lets verified holders own it, in the countries it allows." /> : step > 2 ? <p className="muted small">Verified.</p> : null}
            </li>
            <li className={step === 3 ? "now" : "later"}>
              <h3>Claim</h3>
              {step === 3 ? (
                <div className="stack">
                  {refusal ? (
                    <div className="note refused stack" role="alert">
                      <p><b>Refused on chain.</b> {refusal}</p>
                      <p className="small">Nothing moved. The share stays in the vault, and if nobody eligible claims it by {day(g.expiresAt)} it goes back to the sender.</p>
                    </div>
                  ) : null}
                  <button className="btn full" disabled={!!claim.busy} onClick={doClaim}>{claim.busy ?? (refusal ? "Try again" : "Claim the share")}</button>
                  {claim.error ? <p className="err" role="alert">{claim.error}</p> : null}
                </div>
              ) : null}
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
