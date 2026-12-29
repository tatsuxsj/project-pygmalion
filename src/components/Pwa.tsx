"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export const QUEUE_KEY = "pyg-queue";
export interface QueuedEvent { kind: "weigh_in" | "measurement" | "check_in" | "test"; fields: Record<string, string>; queuedAt: string }

export function readQueue(): QueuedEvent[] { try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; } }
export function writeQueue(q: QueuedEvent[]) { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch {} window.dispatchEvent(new Event("pyg-queue")); }

/** Registers the service worker and flushes the offline queue when the network is back. */
export function Pwa() {
  const router = useRouter();
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const upd = () => { setPending(readQueue().length); setOnline(navigator.onLine); };
    upd();
    async function flush() {
      const q = readQueue(); if (!q.length || !navigator.onLine) return;
      try {
        const res = await fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: q.map((x) => ({ kind: x.kind, fields: x.fields })) }) });
        if (!res.ok) return;
        const out = (await res.json()) as { saved: number[]; failed: Array<{ index: number }> };
        const keep = q.filter((_, i) => out.failed.some((f) => f.index === i));
        writeQueue(keep);
        setMsg(`Synced ${out.saved.length} offline ${out.saved.length === 1 ? "entry" : "entries"}${keep.length ? `, ${keep.length} rejected` : ""}`);
        setTimeout(() => setMsg(null), 5000);
        router.refresh();
      } catch { /* still offline */ }
    }
    const onOnline = () => { upd(); flush(); };
    window.addEventListener("online", onOnline); window.addEventListener("offline", upd); window.addEventListener("pyg-queue", upd);
    flush();
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", upd); window.removeEventListener("pyg-queue", upd); };
  }, [router]);
  if (!pending && online && !msg) return null;
  return (
    <div className="banner" role="status" style={{ position: "fixed", right: 16, bottom: 16, zIndex: 30, background: "var(--pb)", border: "1px solid var(--hl)", borderRadius: 8, padding: "8px 12px", margin: 0 }}>
      {!online ? "Offline · entries will sync when you reconnect" : msg ? msg : `${pending} queued · syncing`}
    </div>
  );
}

/** Wraps a log form: online it submits normally; offline it queues the fields locally. */
export function OfflineForm({ kind, action, children, className }: { kind: QueuedEvent["kind"]; action: (fd: FormData) => void | Promise<void>; children: React.ReactNode; className?: string }) {
  const [queued, setQueued] = useState(false);
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (typeof navigator !== "undefined" && navigator.onLine) return;
    e.preventDefault();
    const fd = new FormData(e.currentTarget); const fields: Record<string, string> = {};
    fd.forEach((v, k) => { if (typeof v === "string" && v !== "") fields[k] = v; });
    if (!fields.occurredAt) fields.occurredAt = new Date().toISOString();
    writeQueue([...readQueue(), { kind, fields, queuedAt: new Date().toISOString() }]);
    e.currentTarget.reset(); setQueued(true); setTimeout(() => setQueued(false), 4000);
  }
  return (
    <form className={className} action={action} onSubmit={onSubmit}>
      {children}
      {queued && <div className="banner">Saved offline · it will sync and recompute when you are back online</div>}
    </form>
  );
}
