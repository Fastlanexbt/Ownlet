"use client";
import { useState } from "react";
import { short } from "@/lib/config";
import { useWallet } from "./WalletProvider";
import { Mark } from "./Logo";

/**
 * Shown right after a new browser wallet is made: the wallet's secret key, to copy or download.
 * With it, the wallet can be opened in any Stellar wallet (Freighter, LOBSTR, xBull) or another browser.
 */
export function BackupSheet() {
  const w = useWallet();
  const [key, setKey] = useState<string>();
  const [ok, setOk] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!w.backupDue || !w.localAddress) return null;
  const reveal = async () => setKey((await import("@/lib/localWallet")).localSecret());
  const download = () => {
    if (!key) return;
    const text = `Ownlet wallet (Stellar Testnet)\n\nAddress: ${w.localAddress}\nSecret key: ${key}\n\nAnyone with the secret key controls this wallet. Keep it private.\nTo open it elsewhere: import the secret key into Freighter, LOBSTR or xBull.\n`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `ownlet-wallet-${w.localAddress!.slice(0, 6)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="signback" role="presentation">
      <div className="signsheet" role="dialog" aria-modal="true" aria-labelledby="backup-title">
        <div className="signbody">
          <span className="signmark"><Mark size={22} /></span>
          <p className="signkicker">Your new wallet</p>
          <h2 id="backup-title">Save your wallet</h2>
          <p className="small" style={{ color: "#b5b5b0", margin: 0 }}>It lives in this browser. Save its secret key so you can open it again if you clear your browser, or import it into Freighter, LOBSTR or xBull.</p>
          <dl className="signrows">
            <div><dt>Address</dt><dd className="mono">{short(w.localAddress, 6)}</dd></div>
            <div><dt>Network</dt><dd>Stellar Testnet</dd></div>
          </dl>
          {key ? (
            <code className="backupkey mono">{key}</code>
          ) : (
            <button className="btn quiet" style={{ background: "#262626", color: "#f2f2ef", borderColor: "#303030" }} onClick={reveal}>Show the secret key</button>
          )}
          {key ? (
            <div className="row" style={{ width: "100%" }}>
              <button className="btn quiet" style={{ background: "#262626", color: "#f2f2ef", borderColor: "#303030" }} onClick={async () => { await navigator.clipboard.writeText(key); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy"}</button>
              <button className="btn quiet" style={{ background: "#262626", color: "#f2f2ef", borderColor: "#303030" }} onClick={download}>Download</button>
            </div>
          ) : null}
          <label className="backupcheck">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} disabled={!key} />
            <span>I saved the secret key somewhere private. Anyone with it controls this wallet.</span>
          </label>
        </div>
        <div className="signbtns">
          <button className="btn quiet" onClick={() => w.closeBackup(false)}>Later</button>
          <button className="btn lime" disabled={!ok} onClick={() => w.closeBackup(true)}>Done</button>
        </div>
      </div>
    </div>
  );
}
