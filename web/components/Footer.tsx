import Link from "next/link";
import { Brand } from "./Logo";

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap in">
        <div className="stack" style={{ maxWidth: 520 }}>
          <Link href="/" className="brand"><Brand /></Link>
          <p>
            Ownlet runs on Stellar testnet. The stock is a test asset issued with OpenZeppelin&apos;s regulated-token
            contracts and has no value.
          </p>
          <p>Hero photo by freestocks on Unsplash (Unsplash License).</p>
        </div>
        <nav aria-label="Footer">
          <Link href="/send">Send a share</Link>
          <Link href="/wallet">Wallet</Link>
          <Link href="/rules">Rules and contracts</Link>
          <a href="https://github.com/Fastlanexbt/Ownlet">Source code</a>
        </nav>
      </div>
    </footer>
  );
}
