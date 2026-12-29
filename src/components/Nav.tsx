"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Status" },
  { href: "/log", label: "Log" },
  { href: "/scans", label: "Scans" },
  { href: "/history", label: "History" },
  { href: "/photos", label: "Photos" },
  { href: "/profile", label: "Profile" },
  { href: "/people", label: "People" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Primary">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={(l.href === "/" ? path === "/" : path.startsWith(l.href)) ? "on" : ""}>{l.label}</Link>
      ))}
    </nav>
  );
}
