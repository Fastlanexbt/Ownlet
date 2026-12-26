"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "./Logo";

const NAV = [
  { href: "/send", label: "Send" },
  { href: "/open", label: "Open a gift" },
  { href: "/wallet", label: "Wallet" },
  { href: "/rules", label: "Rules" },
  { href: "/#how", label: "How it works" },
];

export function Header() {
  const path = usePathname();
  const overPhoto = path === "/";
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const clear = overPhoto && !scrolled;
  return (
    <header className={`topbar${clear ? " clear" : ""}`}>
      <div className="wrap in">
        <Link href="/" className="brand" aria-label="Ownlet home"><Brand /></Link>
        <nav className="navlinks" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>{n.label}</Link>
          ))}
        </nav>
        <div className="navcta">
          <Link href="/open" className={`pill ${clear ? "glass" : "soft"}`}>Open a gift</Link>
          <Link href="/send" className={`pill ${clear ? "lime" : "ink"}`}>Send a stock</Link>
        </div>
      </div>
    </header>
  );
}
