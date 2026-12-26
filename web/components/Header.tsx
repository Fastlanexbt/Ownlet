"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "./Logo";
import { WalletMenu } from "./WalletMenu";

const NAV = [
  { href: "/send", label: "Send" },
  { href: "/open", label: "Open a gift" },
  { href: "/wallet", label: "Your gifts" },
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
  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [menu]);
  const clear = overPhoto && !scrolled && !menu;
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
          <WalletMenu clear={clear} />
          <Link href="/send" className={`pill ${clear ? "lime" : "ink"} sendpill`}>Send a stock</Link>
          <button className={`menubtn${clear ? " onphoto" : ""}`} aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} aria-controls="mobilemenu" onClick={() => setMenu(!menu)}>
            <span /><span />
          </button>
        </div>
      </div>
      {menu ? (
        <nav id="mobilemenu" className="mobilemenu" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>{n.label}</Link>
          ))}
          <Link href="/send" className="btn lime full big">Send a stock</Link>
        </nav>
      ) : null}
    </header>
  );
}
