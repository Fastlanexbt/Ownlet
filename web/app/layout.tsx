import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Header } from "@/components/Header";
import { WalletProvider } from "@/components/WalletProvider";

export const metadata: Metadata = {
  title: "Ownlet: gift a stock with a link",
  description:
    "Send a regulated stock the way you send money: a link, one tap, and the share is theirs. No wallet setup, no fees. The stock's own rules are checked on chain before it lands. Stellar testnet.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#edf0eb", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>
          <Header />
          <main>{children}</main>
          <footer className="wrap wide" style={{ padding: "40px 20px 60px" }}>
            <p className="small muted">
              Ownlet runs on Stellar testnet. The stock is a test asset issued with OpenZeppelin&apos;s regulated-token
              contracts and has no value. <a href="https://github.com/Fastlanexbt/Ownlet">Source code</a>
            </p>
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
