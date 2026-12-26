import { Mark } from "./Logo";

export interface GiftCardProps {
  amount: string;
  symbol: string;
  note?: string;
  rows: [string, React.ReactNode][];
  state?: { text: string; tone?: "ok" | "refuse" | "plain" | "vi" };
  arrive?: boolean;
  kind?: string;
  /** The note was sealed with the link key and opened in this browser. */
  sealed?: boolean;
}

/** A gift, shown the same way everywhere: amount, the stock, the note, and what happened to it. */
export function GiftCard({ amount, symbol, note, rows, state, arrive, kind, sealed }: GiftCardProps) {
  const tone = state?.tone === "ok" ? "chip ok" : state?.tone === "refuse" ? "chip no" : state?.tone === "vi" ? "chip vi" : "chip";
  return (
    <article className={`giftcard${arrive ? " arrive" : ""}`} aria-label={`${amount} ${symbol} gift`}>
      <div className="halo" />
      <div className="top">
        <span className="kind">
          <span style={{ width: 26, height: 26, borderRadius: 8, background: "#121212", display: "grid", placeItems: "center" }}><Mark size={15} /></span>
          {kind ?? "A gift of shares"}
        </span>
        {state ? <span className={tone}>{state.text}</span> : null}
      </div>
      <p className="amount">{amount}</p>
      <p className="what">{symbol}</p>
      {note ? <p className="msg">“{note}”</p> : null}
      {note && sealed ? <p className="sealed">Sealed note, opened with your link. On chain it&apos;s unreadable.</p> : null}
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
