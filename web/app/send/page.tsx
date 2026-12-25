"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { C, FAUCET_SHARES, TOKEN, formatShares, parseShares } from "@/lib/config";
import { tokenLabel } from "@/lib/config";
import { addr, bytes, giftIdForKey, i128, str, u64 } from "@/lib/chain";
import { useWallet } from "@/components/WalletProvider";
import { CreateWallet, TxLink, Verify, useAction } from "@/components/WalletSteps";
import { Certificate } from "@/components/Certificate";

const EXPIRY = [
  { days: 1, label: "1 day" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

export default function SendPage() {
  const w = useWallet();
  const shares = useAction();
  const send = useAction();
  const [faucetTx, setFaucetTx] = useState<string>();
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const [days, setDays] = useState(7);
  const [made, setMade] = useState<{ link: string; id: number; hash: string; amount: bigint; note: string; expires: number }>();
  const [qr, setQr] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (made) QRCode.toDataURL(made.link, { margin: 1, width: 360, color: { dark: "#0f3d35", light: "#f8f9f6" } }).then(setQr);
  }, [made]);

  async function getShares() {
    await shares.run("Sending you test shares…", async () => {
      const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: w.id }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error);
      setFaucetTx(j.data.hash);
      await w.refresh();
    });
  }

  async function createGift() {
    await send.run("Approve with your passkey…", async () => {
      const raw = parseShares(amount);
      if (raw <= 0n) throw new Error("Enter an amount above zero.");
      if (raw > w.balance) throw new Error(`You have ${formatShares(w.balance)} ${TOKEN.symbol}.`);
      const { newLinkKey, callAsWallet, encodeLink } = await import("@/lib/wallet");
      const key = newLinkKey();
      const expires = Math.floor(Date.now() / 1000) + days * 86400;
      const r = await callAsWallet(C.vault, "create", [addr(w.id!), addr(C.token), i128(raw), bytes(key.pub), u64(expires), str(note.trim())]);
      const id = await giftIdForKey(key.pub);
      setMade({ link: `${location.origin}/g#${encodeLink(key.secret)}`, id, hash: r.hash, amount: raw, note: note.trim(), expires });
      await w.refresh();
    });
  }

  const step = !w.id ? 1 : !w.approved ? 2 : w.balance === 0n && !made ? 3 : 4;

  if (made) {
    return (
      <div className="wrap stack-lg" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <h1>Your gift is ready</h1>
        <Certificate
          arrive
          amount={formatShares(made.amount)}
          symbol={tokenLabel(C.token)}
          name={TOKEN.name}
          note={made.note || undefined}
          rows={[["Gift", `#${made.id}`], ["Waiting until", new Date(made.expires * 1000).toLocaleDateString(undefined, { dateStyle: "long" })], ["If unclaimed", "Comes back to you"]]}
          state={{ text: "Waiting for the recipient" }}
        />
        <div className="stack">
          <h2>Send them this link</h2>
          <p className="muted">Anyone with the link can claim the gift, so send it only to them. The secret part after the # never reaches a server.</p>
          <input readOnly value={made.link} onFocus={(e) => e.target.select()} aria-label="Gift link" className="mono" />
          <div className="row">
            <button className="btn" onClick={async () => { await navigator.clipboard.writeText(made.link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? "Copied" : "Copy link"}
            </button>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <button className="btn quiet" onClick={() => navigator.share({ title: "A gift of shares", text: "I sent you a share. Open this link to claim it:", url: made.link }).catch(() => {})}>Share</button>
            ) : null}
          </div>
          {qr ? <img src={qr} alt="QR code of the gift link" width={180} height={180} style={{ borderRadius: 6 }} /> : null}
          <TxLink hash={made.hash} label="Locked in the vault" />
        </div>
        <button className="btn quiet" onClick={() => { setMade(undefined); setNote(""); }}>Send another gift</button>
      </div>
    );
  }

  return (
    <div className="wrap stack-lg" style={{ paddingTop: 20, paddingBottom: 40 }}>
      <div className="stack">
        <h1>Send a share</h1>
        <p className="lede">Pick an amount, add a note, and get a link. The share waits in a vault until they claim it, and comes back to you if they never do.</p>
      </div>
      <ol className="steps">
        <li className={step > 1 ? "done" : "now"}>
          <h3>Your passkey wallet</h3>
          {step === 1 ? <CreateWallet purpose="You need a wallet that holds the shares you give." /> : <p className="muted small mono">{w.id}</p>}
        </li>
        <li className={step > 2 ? "done" : step === 2 ? "now" : "later"}>
          <h3>Verified by the issuer</h3>
          {step === 2 ? <Verify /> : step > 2 ? <p className="muted small">Verified.</p> : null}
        </li>
        <li className={step > 3 ? "done" : step === 3 ? "now" : "later"}>
          <h3>Shares to give</h3>
          {step === 3 ? (
            <div className="stack">
              <p>On testnet the issuer gives every verified wallet {FAUCET_SHARES.toString()} test shares.</p>
              <button className="btn" disabled={!!shares.busy} onClick={getShares}>{shares.busy ?? `Get ${FAUCET_SHARES} test shares`}</button>
              {shares.error ? <p className="err" role="alert">{shares.error}</p> : null}
            </div>
          ) : step > 3 ? (
            <p className="muted small">You hold <span className="num">{formatShares(w.balance)}</span> {TOKEN.symbol}. {faucetTx ? <TxLink hash={faucetTx} label="Received" /> : null}</p>
          ) : null}
        </li>
        <li className={step === 4 ? "now" : "later"}>
          <h3>The gift</h3>
          {step === 4 ? (
            <div className="stack">
              <div className="row">
                <div>
                  <label htmlFor="amt">Shares</label>
                  <input id="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" />
                </div>
                <div>
                  <label htmlFor="exp">Claim within</label>
                  <select id="exp" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                    {EXPIRY.map((x) => <option key={x.days} value={x.days}>{x.label}</option>)}
                  </select>
                </div>
              </div>
              <p className="hint">You can give part of a share, down to 0.0000001.</p>
              <div>
                <label htmlFor="note">Note (optional)</label>
                <textarea id="note" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Happy birthday. Your first share." />
              </div>
              <button className="btn full" disabled={!!send.busy || w.balance === 0n} onClick={createGift}>{send.busy ?? "Create gift link"}</button>
              {send.error ? <p className="err" role="alert">{send.error}</p> : null}
            </div>
          ) : null}
        </li>
      </ol>
    </div>
  );
}

