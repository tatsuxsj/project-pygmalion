import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { ThemeToggle } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Pygmalion",
  description: "A body scanner and status screen for your own stats.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

const THEME_SCRIPT = `(function(){try{var m=localStorage.getItem('pyg-theme');if(m==='light'||m==='dark'){document.documentElement.setAttribute('data-theme',m);}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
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
            <Nav />
            <div className="tools"><ThemeToggle /></div>
          </header>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
