"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/send", label: "Send" },
  { href: "/wallet", label: "Wallet" },
  { href: "/rules", label: "Rules" },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="wrap wide">
      <div className="top">
        <Link href="/" className="brand">Ownlet</Link>
        <nav aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path.startsWith(n.href) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
