"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { C, formatShares, short } from "@/lib/config";
import { stockOf, tokenLabel } from "@/lib/config";
import { ChainError, Drop, Gift, addr, bytes, claimMessage, dropClaimMessage, explainDrop, getDrop, getGift, hasClaimedDrop, openLinkKey, u32 } from "@/lib/chain";
import { openNote } from "@/lib/seal";
import { useWallet } from "@/components/WalletProvider";
import { ChooseWallet, ReadyAccount, Step, Verify, WalletBar, useAction } from "@/components/WalletSteps";
import { GiftCard } from "@/components/GiftCard";
import { TxProof } from "@/components/TxProof";

type Note = { text: string; sealed: boolean; ok: boolean };
type Load = { state: "loading" } | { state: "bad" } | { state: "ok"; gift: Gift; secret: Uint8Array; note: Note } | { state: "drop"; drop: Drop; secret: Uint8Array; note: Note };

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
      const found = await openLinkKey(linkPub(secret));
      if (!found) return setLoad({ state: "bad" });
      if (found.kind === "drop") {
        const drop = await getDrop(found.id);
        return setLoad({ state: "drop", drop, secret, note: await openNote(secret, drop.note) });
      }
      const gift = await getGift(found.id);
      setLoad({ state: "ok", gift, secret, note: await openNote(secret, gift.note) });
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
  if (load.state === "drop") return <DropView drop={load.drop} secret={load.secret} note={load.note} reload={read} />;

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
        <GiftCard kind={stockOf(g.token) ? "A gift of shares" : "A test gift"} amount={formatShares(g.amount)} symbol={tokenLabel(g.token)} note={load.note.ok ? load.note.text || undefined : "A sealed note this link can't open."} sealed={load.note.sealed && load.note.ok} rows={rows} state={state} arrive />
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

/** A group gift: one link, a share for each wallet that claims, until they run out. */
function DropView({ drop: d, secret, note, reload }: { drop: Drop; secret: Uint8Array; note: Note; reload: () => Promise<void> }) {
  const w = useWallet();
  const [claimed, setClaimed] = useState<{ hash: string; seconds: number }>();
  const [refusal, setRefusal] = useState<string>();
  const [already, setAlready] = useState<boolean>();
  const opened = useRef(Date.now());
  const claim = useAction();
  const back = useAction();

  useEffect(() => {
    if (!w.id) return setAlready(undefined);
    let live = true;
    hasClaimedDrop(d.id, w.id).then((v) => live && setAlready(v)).catch(() => {});
    return () => { live = false; };
  }, [d.id, d.claimed, w.id]);

  async function doClaim() {
    if (!w.id) return;
    setRefusal(undefined);
    await claim.run(w.kind === "stellar" ? "Approve in your wallet…" : w.kind === "local" ? "Claiming…" : "Approve with your passkey…", async () => {
      const { signWithLink, callAsWallet } = await import("@/lib/wallet");
      const sig = signWithLink(secret, await dropClaimMessage(d.id, w.id!));
      try {
        const r = await callAsWallet(C.drops, "claim", [u32(d.id), addr(w.id!), bytes(sig)]);
        setClaimed({ hash: r.hash, seconds: Math.round((Date.now() - opened.current) / 1000) });
        setAlready(true);
        await w.refresh();
        await reload();
        // Stellar RPC can serve the ledger before the claim for a few seconds: read the count again.
        for (const ms of [3000, 8000]) setTimeout(() => { reload().catch(() => {}); }, ms);
      } catch (e) {
        if (e instanceof ChainError && (e.code === "Error(Contract, #387)" || e.code === "Error(Contract, #321)")) {
          setRefusal(e.message);
          return;
        }
        throw new Error(explainDrop(e));
      }
    });
  }
  async function returnIt() {
    await back.run("Returning…", async () => {
      const { callSponsored } = await import("@/lib/wallet");
      await callSponsored(C.drops, "refund", [u32(d.id)]);
      await reload();
    });
  }

  const now = Date.now() / 1000;
  const left = d.slots - d.claimed;
  const expired = d.status === "Open" && now >= d.expiresAt;
  const state = already ? { text: "You claimed yours", tone: "ok" as const }
    : d.status === "Done" ? { text: `All ${d.slots} claimed`, tone: "plain" as const }
    : d.status === "Closed" ? { text: "Closed by the sender", tone: "plain" as const }
    : d.status === "Refunded" ? { text: "Returned to the sender", tone: "plain" as const }
    : expired ? { text: "Expired", tone: "plain" as const }
    : refusal ? { text: "Refused by the rules, still open", tone: "refuse" as const }
    : { text: `${left} of ${d.slots} left`, tone: "vi" as const };
  const rows: [string, React.ReactNode][] = [
    ["From", <span key="f" className="mono" title={d.sender}>{short(d.sender, 5)}</span>],
    ["Claimed", `${d.claimed} of ${d.slots}`],
    ["Open until", day(d.expiresAt)],
    ["Group gift", `#${d.id}`],
  ];
  const step = !w.id || (w.kind !== "passkey" && !w.account.exists) ? 1 : !w.approved ? 2 : 3;

  return (
    <div className="wrap narrow block-sm stack-lg">
      <div style={{ paddingTop: 28 }}>
        <GiftCard kind={`A group gift · ${d.slots} people`} amount={formatShares(d.perClaim)} symbol={`${tokenLabel(d.token)} each`} note={note.ok ? note.text || undefined : "A sealed note this link can't open."} sealed={note.sealed && note.ok} rows={rows} state={state} arrive />
        <div className="slots" aria-label={`${d.claimed} of ${d.slots} shares claimed`}><span style={{ width: `${(d.claimed / d.slots) * 100}%` }} /></div>
      </div>

      {already ? (
        <div className="stack">
          <h2>Your share is in your wallet.<span className="soft">No crypto, no fee.</span></h2>
          {claimed ? <p className="note okline">From opening the link to owning the share: <b className="num">{claimed.seconds} s</b>.</p> : <p className="muted">Each wallet can claim once from a group link.</p>}
          {claimed ? <TxProof hash={claimed.hash} me={w.id} title="Proof, read back from Stellar" /> : null}
          <div className="row" style={{ flexWrap: "wrap", maxWidth: 440 }}>
            <Link href="/wallet" className="btn">See your wallet</Link>
            <Link href="/send" className="btn quiet">Send a stock to someone</Link>
          </div>
        </div>
      ) : d.status === "Done" ? (
        <p className="lede">Every share in this group gift has been claimed.</p>
      ) : d.status !== "Open" ? (
        <p className="lede">This group gift is no longer open. {d.status === "Refunded" ? "Its time ran out, so what was left went back to the sender." : "The sender closed it and took back what was left."}</p>
      ) : expired ? (
        <div className="stack">
          <p className="lede">This group gift closed on {day(d.expiresAt)}. What&apos;s left goes back to the sender; anyone can trigger that.</p>
          <button className="btn quiet" disabled={!!back.busy} onClick={returnIt}>{back.busy ?? "Return the rest to the sender"}</button>
          {back.error ? <p className="err">{back.error}</p> : null}
        </div>
      ) : (
        <div className="stack-lg">
          <div className="stack">
            <span className="eyebrow">For your group</span>
            <h1>A share for each of you<span className="soft">{left} left, claim yours.</span></h1>
            <p className="lede">One link for everyone. Each wallet can claim one share, and you pay nothing.</p>
          </div>
          <ol className="steps">
            <Step n={1} state={step > 1 ? "done" : "now"} title="Your wallet">
              {step === 1 ? (w.id ? <><WalletBar /><ReadyAccount needUsdc={false} /></> : <ChooseWallet purpose="A wallet will hold your share. Make one here in a click, or connect yours. No crypto, no fee." />) : <WalletBar />}
            </Step>
            <Step n={2} state={step > 2 ? "done" : step === 2 ? "now" : "later"} title="Get verified">
              {step === 2 ? <Verify intro="The stock's issuer only lets verified holders own it, in the countries it allows." /> : step > 2 ? <p className="muted small">Verified.</p> : null}
            </Step>
            <Step n={3} state={step === 3 ? "now" : "later"} title="Claim your share">
              {step === 3 ? (
                <>
                  {refusal ? (
                    <div className="note refused stack" role="alert">
                      <p><b>Refused on chain.</b> {refusal}</p>
                      <p className="small">Nothing moved, and your spot is still free for an eligible wallet.</p>
                    </div>
                  ) : null}
                  <button className="btn lime full big" disabled={!!claim.busy || already === undefined} onClick={doClaim}>{claim.busy ?? (refusal ? "Try again" : "Claim my share")}</button>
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
