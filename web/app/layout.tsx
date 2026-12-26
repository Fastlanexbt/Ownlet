import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WalletProvider } from "@/components/WalletProvider";
import { SignSheet } from "@/components/SignSheet";
import { BackupSheet } from "@/components/BackupSheet";

export const metadata: Metadata = {
  title: "Ownlet: gift a stock with a link",
  description:
    "Send a regulated stock the way you send money: a link, one tap, and the share is theirs. No wallet setup, no fees. The stock's own rules are checked on chain before it lands. Stellar testnet.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = { themeColor: "#f6f6f5", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>
          <div className="notice">Stellar testnet demo. The stocks are <b>test tokens with no value</b>, paid for in Circle&apos;s testnet USDC. <a href="/rules">How it works</a></div>
          <Header />
          <main>{children}</main>
          <Footer />
          <SignSheet />
          <BackupSheet />
        </WalletProvider>
      </body>
    </html>
  );
}
