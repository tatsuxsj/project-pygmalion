"use client";

import { useEffect, useState } from "react";

type Mode = "system" | "light" | "dark";

export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    try { const m = localStorage.getItem("pyg-theme") as Mode | null; if (m) setMode(m); } catch {}
  }, []);
  function apply(m: Mode) {
    setMode(m);
    try { localStorage.setItem("pyg-theme", m); } catch {}
    const root = document.documentElement;
    if (m === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", m);
  }
  return (
    <div className="seg" role="group" aria-label="Theme">
      {(["light", "system", "dark"] as Mode[]).map((m) => (
        <button key={m} type="button" className={mode === m ? "on" : ""} onClick={() => apply(m)}>
          {m === "light" ? "Bioscan" : m === "dark" ? "Obsidian" : "Auto"}
        </button>
      ))}
    </div>
  );
}
