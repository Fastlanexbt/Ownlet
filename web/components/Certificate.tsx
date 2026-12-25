import { useId } from "react";

/** Hypotrochoid rosette, the line pattern used on engraved certificates and banknotes. */
function rosette(cx: number, cy: number, R: number, r: number, d: number, scale: number, steps = 900): string {
  const k = (R - r) / r;
  const turns = r / gcd(R, r);
  let p = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI * turns;
    const x = cx + scale * ((R - r) * Math.cos(t) + d * Math.cos(k * t));
    const y = cy + scale * ((R - r) * Math.sin(t) - d * Math.sin(k * t));
    p += `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return p;
}
function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a; }

/** A wavy engraved band along the frame edge. */
function band(w: number, h: number, inset: number, amp: number, period: number, phase: number): string {
  const pts: string[] = [];
  const per = 2 * (w + h - 4 * inset);
  const n = Math.ceil(per / 3);
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * per;
    let x: number, y: number, nx: number, ny: number;
    const top = w - 2 * inset, side = h - 2 * inset;
    if (s < top) { x = inset + s; y = inset; nx = 0; ny = 1; }
    else if (s < top + side) { x = w - inset; y = inset + (s - top); nx = -1; ny = 0; }
    else if (s < 2 * top + side) { x = w - inset - (s - top - side); y = h - inset; nx = 0; ny = -1; }
    else { x = inset; y = h - inset - (s - 2 * top - side); nx = 1; ny = 0; }
    const o = amp * Math.sin((s / period) * 2 * Math.PI + phase);
    pts.push(`${(x + nx * o).toFixed(1)} ${(y + ny * o).toFixed(1)}`);
  }
  return "M" + pts.join("L") + "Z";
}

export function Seal({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path d={rosette(50, 50, 105, 41, 50, 0.4, 4000)} fill="none" stroke="var(--gold)" strokeWidth="0.22" />
      <path d={rosette(50, 50, 84, 31, 22, 0.42, 3000)} fill="none" stroke="var(--gold)" strokeWidth="0.22" opacity="0.85" />
      <circle cx="50" cy="50" r="9" fill="var(--paper)" stroke="var(--gold)" strokeWidth="0.6" />
      <text x="50" y="53.5" textAnchor="middle" fontFamily="var(--serif)" fontSize="9" fill="var(--gold)">O</text>
    </svg>
  );
}

export function Frame() {
  const W = 600, H = 400;
  const id = useId();
  return (
    <svg className="frame" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <rect x="6" y="6" width={W - 12} height={H - 12} fill="none" stroke="var(--ink)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      {[0, 1.1, 2.2].map((ph, i) => (
        <path key={id + i} d={band(W, H, 13, 3.2, 9, ph)} fill="none" stroke="var(--ink)" strokeWidth="0.5" opacity="0.55" vectorEffect="non-scaling-stroke" />
      ))}
      <rect x="20" y="20" width={W - 40} height={H - 40} fill="none" stroke="var(--ink)" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface CertProps {
  amount: string;
  symbol: string;
  name: string;
  note?: string;
  rows: [string, React.ReactNode][];
  state?: { text: string; tone?: "ok" | "refuse" | "plain" };
  arrive?: boolean;
  kind?: string;
}

export function Certificate({ amount, symbol, name, note, rows, state, arrive, kind }: CertProps) {
  return (
    <article className={`cert${arrive ? " arrive" : ""}`} aria-label={`${amount} ${symbol} share gift`}>
      <Frame />
      <div className="inner">
        <p className="kind">{kind ?? "A gift of shares"}</p>
        <p className="amount">{amount}</p>
        <p className="what">{symbol}</p>
        {note ? <p className="msg">“{note}”</p> : null}
        <dl>
          {rows.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {state ? (
          <span className="state" style={{ color: state.tone === "refuse" ? "var(--refuse)" : state.tone === "ok" ? "var(--ok)" : "var(--ink)" }}>
            {state.text}
          </span>
        ) : null}
      </div>
      <Seal className="seal" />
    </article>
  );
}
