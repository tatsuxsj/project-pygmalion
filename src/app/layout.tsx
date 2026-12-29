import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Pwa } from "@/components/Pwa";
import { authRequired, currentUser } from "@/auth/session";
import { signOut } from "./auth-actions";

export const metadata: Metadata = {
  title: "Pygmalion",
  description: "A body scanner and status screen for your own stats.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Pygmalion", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F6F8FB" }, { media: "(prefers-color-scheme: dark)", color: "#0C0912" }] };

const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('pyg-theme');if(m==='light'||m==='dark'){document.documentElement.setAttribute('data-theme',m);}}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Sora:wght@400;500;600&family=Chakra+Petch:wght@500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" />
      </head>
      <body>
        <div className="shell">
          <header className="topbar">
            <a className="brand" href="/"><i aria-hidden="true" />Pygmalion · Status</a>
            {user && <Nav />}
            <div className="tools">
              {user && authRequired() && <form action={signOut} className="acct"><span title={user.email}>{user.name}</span><button type="submit">Sign out</button></form>}
              <ThemeToggle />
            </div>
          </header>
          <main>{children}</main>
        </div>
        <Pwa />
      </body>
    </html>
  );
}
