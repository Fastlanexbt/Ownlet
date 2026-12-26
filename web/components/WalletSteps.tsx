"use client";
import { useState } from "react";
import { COUNTRIES, countryName, isBlocked, short, txUrl } from "@/lib/config";
import { useWallet } from "./WalletProvider";

export function useAction() {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  async function run<T>(label: string, f: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    setError(undefined);
    try {
      return await f();
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      setError(/NotAllowedError|cancel|abort/i.test(m) ? "The passkey prompt was closed. Try again." : m);
      return undefined;
    } finally {
      setBusy(undefined);
    }
  }
  return { busy, error, run, setError };
}

export function CreateWallet({ purpose }: { purpose: string }) {
  const w = useWallet();
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  return (
    <div className="stack">
      <p>{purpose}</p>
      <div>
        <label htmlFor="wname">Your name, to label the passkey</label>
        <input id="wname" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada" autoComplete="name" />
      </div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn lime" disabled={!!busy} onClick={() => run("Creating your wallet…", () => w.create(name.trim()))}>
          {busy === "Creating your wallet…" ? busy : "Create with a passkey"}
        </button>
        <button className="btn quiet" disabled={!!busy} onClick={() => run("Signing in…", () => w.signIn())}>
          {busy === "Signing in…" ? busy : "I have one"}
        </button>
      </div>
      <p className="hint">Your fingerprint, face or device PIN is the key. Nothing to write down, and Ownlet pays the network fee.</p>
      {error ? <p className="err" role="alert">{error}</p> : null}
    </div>
  );
}

export interface Approved { country: number; txs: string[] }

export function Verify({ onDone, intro }: { onDone?: (a: Approved) => void; intro?: string }) {
  const w = useWallet();
  const { busy, error, run } = useAction();
  const [country, setCountry] = useState(566);
  const [txs, setTxs] = useState<string[]>([]);
  async function go() {
    await run("Verifying with the issuer…", async () => {
      let proof: string | undefined;
      if (w.kind !== "passkey") {
        const { proveOwnership } = await import("@/lib/wallet");
        proof = await proveOwnership(w.id!, country);
      }
      const r = await fetch("/api/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: w.id, country, proof }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error);
      setTxs(j.data.txs ?? []);
      await w.refresh();
      onDone?.({ country, txs: j.data.txs ?? [] });
    });
  }
  return (
    <div className="stack">
      <p>{intro ?? "A regulated stock only goes to holders its issuer has verified. Tell the issuer where you live."}</p>
      <div>
        <label htmlFor="country">Country of residence</label>
        <select id="country" value={country} onChange={(e) => setCountry(Number(e.target.value))}>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>{c.name}</option>
          ))}
        </select>
        {isBlocked(country) ? (
          <p className="hint" style={{ color: "var(--refuse)" }}>
            This stock&apos;s issuer does not allow holders resident in {countryName(country)}. You can still verify, to see the rule refuse the gift on chain.
          </p>
        ) : null}
      </div>
      <button className="btn" disabled={!!busy || !w.id} onClick={go}>{busy ?? "Verify"}</button>
      {w.kind !== "passkey" ? <p className="hint">Your wallet first signs a free message proving it&apos;s yours. It is never sent to the network.</p> : null}
      <p className="hint">Demo verification: on testnet you declare your country and the issuer service registers it. In production a KYC provider would confirm it.</p>
      {txs.length ? <p className="tx">Registered on chain: {txs.map((h, i) => <a key={h} href={txUrl(h)} target="_blank" rel="noreferrer">{i ? ", " : ""}{short(h, 6)}</a>)}</p> : null}
      {error ? <p className="err" role="alert">{error}</p> : null}
    </div>
  );
}

export function TxLink({ hash, label = "View on chain" }: { hash: string; label?: string }) {
  return <a className="tx" style={{ display: "inline-block" }} href={txUrl(hash)} target="_blank" rel="noreferrer">{label}: {short(hash, 6)}</a>;
}

export function Step({ n, state, title, children }: { n: number; state: "done" | "now" | "later"; title: string; children?: React.ReactNode }) {
  return (
    <li className={state} aria-current={state === "now" ? "step" : undefined}>
      <span className="dot">{state === "done" ? "✓" : n}</span>
      <div className="body">
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  );
}

/**
 * Two ways in, side by side: create a Stellar wallet in this browser (one click, nothing to write
 * down), or connect one you already have (Freighter, xBull, LOBSTR, Albedo...). Ownlet pays the fees
 * either way.
 */
export function ChooseWallet({ purpose }: { purpose: string; lead?: string }) {
  const w = useWallet();
  const { busy, error, run } = useAction();
  const [label, setLabel] = useState<string>();
  return (
    <div className="stack">
      <p>{purpose}</p>
      <div className="walletpick">
        <button className="btn lime big" disabled={!!busy} onClick={() => run("create", () => w.createLocal(setLabel))}>
          {busy === "create" ? label ?? "Creating your wallet…" : w.localAddress ? `Open my wallet ${short(w.localAddress, 4)}` : "Create a wallet"}
        </button>
        <button className="btn big" disabled={!!busy} onClick={() => run("connect", () => w.connectStellar())}>
          {busy === "connect" ? "Opening your wallet…" : "Connect a Stellar wallet"}
        </button>
      </div>
      <p className="hint">
        {w.localAddress ? <><b>Open my wallet</b> uses the wallet already kept in this browser.</> : <><b>Create a wallet</b> makes a Stellar wallet in this browser in a few seconds: no app, no passkey. You can save its key right after.</>}
        {" "}<b>Connect</b> works with Freighter (now Varial), xBull, LOBSTR, Albedo, Hana and more, set to Testnet. Ownlet pays every network fee.
      </p>
      {error ? <p className="err" role="alert">{error}</p> : null}
    </div>
  );
}

/** For a Stellar wallet that is new to testnet: activate it, then let it hold USDC. */
export function ReadyAccount({ needUsdc = true }: { needUsdc?: boolean }) {
  const w = useWallet();
  const { busy, error, run } = useAction();
  if (!w.id) return null;
  if (!w.account.exists)
    return (
      <div className="stack">
        <p>This wallet isn&apos;t active on Stellar testnet yet. Testnet accounts are free: Ownlet asks Stellar&apos;s friendbot to open it with test XLM.</p>
        <button className="btn" disabled={!!busy} onClick={() => run("Activating…", async () => {
          const r = await fetch("/api/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: w.id }) });
          const j = await r.json();
          if (!j.success) throw new Error(j.error);
          await w.refresh();
        })}>{busy ?? "Activate on testnet"}</button>
        {error ? <p className="err" role="alert">{error}</p> : null}
      </div>
    );
  if (needUsdc && !w.account.usdcTrust)
    return (
      <div className="stack">
        <p>Let this wallet hold USDC. Your wallet asks you to approve adding Circle&apos;s USDC. It may show a fee: Ownlet pays it, so your XLM doesn&apos;t move.</p>
        <button className="btn" disabled={!!busy} onClick={() => run("Approve in your wallet…", async () => {
          const { addUsdcTrustline } = await import("@/lib/wallet");
          await addUsdcTrustline(w.id!);
          await w.refresh();
        })}>{busy ?? "Add USDC to this wallet"}</button>
        {error ? <p className="err" role="alert">{error}</p> : null}
      </div>
    );
  return null;
}

/** A one-line view of the wallet in use, with a way to switch. */
export function WalletBar() {
  const w = useWallet();
  const [copied, setCopied] = useState(false);
  if (!w.id) return null;
  return (
    <div className="walletbar">
      <span className="chip">{w.kind === "local" ? "Wallet in this browser" : w.kind === "stellar" ? "Stellar wallet" : "Passkey wallet"}</span>
      <code className="mono" title={w.id}>{short(w.id, 6)}</code>
      <button className="linkish" onClick={async () => { await navigator.clipboard.writeText(w.id!); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy address"}</button>
      <button className="linkish" onClick={() => w.signOut()}>Switch wallet</button>
    </div>
  );
}
