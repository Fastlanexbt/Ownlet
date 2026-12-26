import Link from "next/link";
import { C, contractUrl } from "@/lib/config";
import { Brand } from "./Logo";

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="cols">
          <div className="stack" style={{ maxWidth: 420 }}>
            <Link href="/" className="brand"><Brand /></Link>
            <p>Gift a stock with a link. The stock&apos;s own rules are checked on chain before it lands, and unclaimed gifts go back to the sender.</p>
            <p className="small">Runs on Stellar testnet. The stocks are test tokens with no value; prices are the real stocks&apos;.</p>
          </div>
          <div>
            <h4>Product</h4>
            <nav aria-label="Product">
              <Link href="/send">Send a stock</Link>
              <Link href="/open">Open a gift</Link>
              <Link href="/wallet">Your wallet</Link>
              <Link href="/rules">Rules and contracts</Link>
              <Link href="/#how">How it works</Link>
            </nav>
          </div>
          <div>
            <h4>Proof</h4>
            <nav aria-label="Proof">
              <a href="https://github.com/Fastlanexbt/Ownlet#judges-start-here">Judges start here</a>
              <a href="https://github.com/Fastlanexbt/Ownlet/blob/main/docs/attacks.md">Attack results</a>
              <a href="https://github.com/Fastlanexbt/Ownlet/blob/main/docs/security.md">Security notes</a>
              <a href={contractUrl(C.vault)}>Vault on the explorer</a>
            </nav>
          </div>
          <div>
            <h4>Build</h4>
            <nav aria-label="Build">
              <a href="https://github.com/Fastlanexbt/Ownlet">Source code</a>
              <a href="https://github.com/OpenZeppelin/stellar-contracts">OpenZeppelin Stellar contracts</a>
              <a href="https://github.com/stellar/smart-account-kit">Smart Account Kit</a>
              <a href="https://stellar.org">Stellar</a>
            </nav>
          </div>
        </div>
      </div>
      <div className="wrap">
        <div className="base">
          <span>MIT licensed. Photos from Unsplash (Unsplash License).</span>
          <span>Built for Stellar Hacks: Full Orbit.</span>
        </div>
      </div>
    </footer>
  );
}
