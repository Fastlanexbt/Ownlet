"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { C, formatShares, short } from "@/lib/config";
import { stockOf, tokenLabel } from "@/lib/config";
import { ChainError, Gift, addr, bytes, claimMessage, getGift, giftIdForKey, u32 } from "@/lib/chain";
import { useWallet } from "@/components/WalletProvider";
import { ChooseWallet, ReadyAccount, Step, Verify, WalletBar, useAction } from "@/components/WalletSteps";
import { GiftCard } from "@/components/GiftCard";
import { TxProof } from "@/components/TxProof";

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
    await claim.run(w.kind === "stellar" ? "Approve in your wallet…" : w.kind === "local" ? "Claiming…" : "Approve with your passkey…", async () => {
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

  if (load.state === "loading") return <div className="wrap narrow block-sm"><p className="muted" style={{ paddingTop: 40 }}>Opening your gift…</p></div>;
  if (load.state === "bad")
    return (
      <div className="wrap narrow block-sm stack" style={{ paddingTop: 64 }}>
        <h1>This link doesn&apos;t open a gift<span className="soft">yet.</span></h1>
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
    : refusal ? { text: "Refused by the rules, still waiting", tone: "refuse" as const }
    : { text: "Waiting for you", tone: "vi" as const };

  const rows: [string, React.ReactNode][] = [
    ["From", <span key="f" className="mono" title={g.sender}>{short(g.sender, 5)}</span>],
    g.status === "Claimed"
      ? ["Owner", <span key="o" className="mono" title={g.recipient}>{short(g.recipient ?? "", 5)}</span>]
      : ["Claim by", day(g.expiresAt)],
    ["Gift", `#${g.id}`],
  ];

  const step = !w.id || (w.kind !== "passkey" && !w.account.exists) ? 1 : !w.approved ? 2 : 3;

  return (
    <div className="wrap narrow block-sm stack-lg">
      <div style={{ paddingTop: 28 }}>
        <GiftCard kind={stockOf(g.token) ? "A gift of shares" : "A test gift"} amount={formatShares(g.amount)} symbol={tokenLabel(g.token)} note={g.note || undefined} rows={rows} state={state} arrive />
      </div>

      {g.status === "Claimed" ? (
        <div className="stack">
          <h2>{mine ? <>The share is yours.<span className="soft">No crypto, no fee.</span></> : "This gift was already claimed"}</h2>
          {mine ? (
            <>
              <p className="lede">It sits in your {w.kind === "local" ? "new wallet in this browser" : w.kind === "stellar" ? "own Stellar wallet" : "passkey wallet"}. You paid no fee.</p>
              {claimed ? <p className="note okline">From opening the link to owning the share: <b className="num">{claimed.seconds} s</b>.</p> : null}
              {claimed ? <TxProof hash={claimed.hash} me={w.id} title="Proof, read back from Stellar" /> : null}
              <div className="row" style={{ flexWrap: "wrap", maxWidth: 440 }}>
                <Link href="/wallet" className="btn">See your wallet</Link>
                <Link href="/send" className="btn quiet">Send a stock to someone</Link>
              </div>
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
            <span className="eyebrow">For you</span>
            <h1>Someone sent you a share<span className="soft">claim it in three steps.</span></h1>
            <p className="lede">You don&apos;t need crypto or an app, and you pay nothing.</p>
          </div>
          <ol className="steps">
            <Step n={1} state={step > 1 ? "done" : "now"} title="Your wallet">
              {step === 1 ? (w.id ? <><WalletBar /><ReadyAccount needUsdc={false} /></> : <ChooseWallet purpose="A wallet will hold the share. Make one here in a click, or connect yours. No crypto, no fee." />) : <WalletBar />}
            </Step>
            <Step n={2} state={step > 2 ? "done" : step === 2 ? "now" : "later"} title="Get verified">
              {step === 2 ? <Verify intro="The stock's issuer only lets verified holders own it, in the countries it allows." /> : step > 2 ? <p className="muted small">Verified.</p> : null}
            </Step>
            <Step n={3} state={step === 3 ? "now" : "later"} title="Claim">
              {step === 3 ? (
                <>
                  {refusal ? (
                    <div className="note refused stack" role="alert">
                      <p><b>Refused on chain.</b> {refusal}</p>
                      <p className="small">Nothing moved. The share stays in the vault, and if nobody eligible claims it by {day(g.expiresAt)} it goes back to the sender.</p>
                    </div>
                  ) : null}
                  <button className="btn lime full big" disabled={!!claim.busy} onClick={doClaim}>{claim.busy ?? (refusal ? "Try again" : "Claim the share")}</button>
                  {claim.error ? <p className="err" role="alert">{claim.error}</p> : null}
                </>
              ) : null}
            </Step>
          </ol>
        </div>
      )}
    </div>
  );
}
