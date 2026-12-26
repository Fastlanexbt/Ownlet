"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { decodeLinkKey } from "@/lib/link";
import { Mark } from "@/components/Logo";

/** Pull the gift key out of whatever was pasted: the whole link, the part after #, or the key alone. */
function keyFrom(pasted: string): string | null {
  const t = pasted.trim().replace(/^<|>$/g, "");
  if (!t) return null;
  const hash = t.includes("#") ? t.slice(t.lastIndexOf("#") + 1) : t;
  const k = hash.trim().replace(/[^A-Za-z0-9_-]/g, "");
  return decodeLinkKey(k) ? k : null;
}

export default function OpenPage() {
  const router = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState<string>();

  function open(e: React.FormEvent) {
    e.preventDefault();
    const k = keyFrom(v);
    if (!k) {
      setErr(v.includes("#") || v.length > 40
        ? "That link looks cut off. Copy the whole link, right to the end: the part after the # is the key."
        : "Paste the whole gift link someone sent you. It looks like ownlet.vercel.app/g#…");
      return;
    }
    router.push(`/g#${k}`);
  }

  return (
    <div className="wrap block-sm">
      <section className="openbox" aria-labelledby="open-h">
        <div className="stack">
          <span className="eyebrow" style={{ color: "var(--lime)" }}>Open a gift</span>
          <h1 id="open-h">Paste your gift link.</h1>
          <p className="lede">Use the whole link you were sent. The part after the # is the key to the gift; it stays in your browser and never reaches Ownlet&apos;s servers.</p>
          <form onSubmit={open}>
            <input aria-label="Your gift link" placeholder="https://ownlet.vercel.app/g#…" value={v} onChange={(e) => { setV(e.target.value); setErr(undefined); }} spellCheck={false} autoComplete="off" autoFocus />
            <button className="btn lime big" type="submit">Open the gift</button>
          </form>
          {err ? <p className="err" role="alert">{err}</p> : <p className="small" style={{ color: "#9a9a95" }}>Opening is free. If the gift is still waiting, you&apos;ll create a wallet in one click (or connect yours) and claim it in about half a minute.</p>}
        </div>
        <div className="art" aria-hidden>
          <OpenArt />
        </div>
      </section>
      <div className="grid3 block-sm" style={{ paddingBottom: 0 }}>
        <div className="panel stack"><h3>No app, no crypto</h3><p className="muted small">Your phone&apos;s fingerprint or face makes the wallet. Ownlet pays every network fee.</p></div>
        <div className="panel stack"><h3>Checked before it lands</h3><p className="muted small">The stock&apos;s own rules check you are a verified holder in an allowed country, on chain.</p></div>
        <div className="panel stack"><h3>Only works once</h3><p className="muted small">Once claimed, the link is spent. If nobody opens it in time, the shares go back to the sender.</p></div>
      </div>
    </div>
  );
}

function OpenArt() {
  return (
    <svg width="300" height="260" viewBox="0 0 300 260" role="img">
      <defs>
        <radialGradient id="g" cx="50%" cy="40%" r="60%"><stop offset="0" stopColor="#d8f35c" stopOpacity=".5" /><stop offset="1" stopColor="#d8f35c" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="150" cy="130" r="118" fill="url(#g)" />
      <g transform="rotate(-6 150 130)">
        <rect x="52" y="52" width="196" height="150" rx="22" fill="#fff" />
        <rect x="72" y="74" width="34" height="34" rx="10" fill="#121212" /><circle cx="89" cy="91" r="7" fill="none" stroke="#d8f35c" strokeWidth="3" />
        <text x="72" y="150" fontFamily="inherit" fontSize="40" fontWeight="600" fill="#121212" letterSpacing="-2">0.0724</text>
        <text x="72" y="174" fontFamily="inherit" fontSize="13" fill="#8a8a8a">tNVDA shares</text>
        <rect x="186" y="78" width="44" height="22" rx="11" fill="#efe9fe" />
      </g>
      
    </svg>
  );
}
