"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export interface PhotoItem { id: number; takenAt: string; view: string }

/** Resizes in the browser (max 1400 px, JPEG) before upload so photos stay small in the database. */
export function PhotoUpload() {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null);
    const form = e.currentTarget; const file = fileRef.current?.files?.[0]; if (!file) { setErr("Choose a photo."); return; }
    setBusy(true);
    try {
      const bmp = await createImageBitmap(file); const max = 1400; const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
      cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.82));
      const fd = new FormData(form); fd.set("photo", new File([blob], "photo.jpg", { type: "image/jpeg" }));
      const r = await fetch("/api/photos", { method: "POST", body: fd }); if (!r.ok) throw new Error((await r.json()).error ?? "upload failed");
      form.reset(); router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : "Upload failed"); } finally { setBusy(false); }
  }
  const local = useMemo(() => { const d = new Date(); d.setSeconds(0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }, []);
  return (
    <form className="card form" onSubmit={onSubmit}>
      <div className="ph"><span>Add a photo</span><span>same light, same spot, same distance</span></div>
      <div className="grid3">
        <div className="field"><label htmlFor="photo">Photo</label><input ref={fileRef} id="photo" name="photo" type="file" accept="image/*" capture="environment" required /></div>
        <div className="field"><label htmlFor="view">View</label><select id="view" name="view" defaultValue="front"><option value="front">Front</option><option value="side">Side</option><option value="back">Back</option></select></div>
        <div className="field"><label htmlFor="takenAt">Taken</label><input id="takenAt" name="takenAt" type="datetime-local" defaultValue={local} /></div>
      </div>
      <div className="actions"><button className="btn" type="submit" disabled={busy}>{busy ? "Uploading…" : "Upload"}</button>{err && <span className="hint" style={{ color: "var(--warn)" }}>{err}</span>}<span className="hint">Resized to 1400 px in your browser before upload.</span></div>
    </form>
  );
}

/** Two photos, side by side or overlaid, with alignment guides and a nudge for the second one. */
export function PhotoCompare({ photos }: { photos: PhotoItem[] }) {
  const [view, setView] = useState<string>(photos.find((p) => p.view === "front") ? "front" : photos[0]?.view ?? "front");
  const ofView = useMemo(() => photos.filter((p) => p.view === view).sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)), [photos, view]);
  const [a, setA] = useState<number | null>(null); const [b, setB] = useState<number | null>(null);
  useEffect(() => { setA(ofView[0]?.id ?? null); setB(ofView[ofView.length - 1]?.id ?? null); }, [ofView]);
  const [mode, setMode] = useState<"side" | "overlay">("side");
  const [opacity, setOpacity] = useState(0.5); const [grid, setGrid] = useState(true);
  const [dy, setDy] = useState(0); const [scale, setScale] = useState(1); const [dx, setDx] = useState(0);
  const [guides, setGuides] = useState([12, 30, 52, 92]);
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "2-digit" });
  const pa = photos.find((p) => p.id === a), pb = photos.find((p) => p.id === b);
  const views = Array.from(new Set(photos.map((p) => p.view)));
  if (!photos.length) return <p className="muted">No photos yet. Upload a front, side and back photo after each full scan.</p>;
  const Guides = () => (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {grid && <div style={{ position: "absolute", inset: 0, backgroundImage: "linear-gradient(var(--hl) 1px, transparent 1px), linear-gradient(90deg, var(--hl) 1px, transparent 1px)", backgroundSize: "10% 10%", opacity: .7 }} />}
      <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: 1, background: "var(--acc2)", opacity: .8 }} />
      {guides.map((g, i) => <div key={i} style={{ position: "absolute", left: 0, right: 0, top: `${g}%`, height: 1, background: "var(--acc)", opacity: .9 }} />)}
    </div>
  );
  const Img = ({ id, alt, style }: { id: number; alt: string; style?: React.CSSProperties }) => <img src={`/api/photos/${id}`} alt={alt} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", ...style }} />;
  const nudge = { transform: `translate(${dx}%, ${dy}%) scale(${scale})`, transformOrigin: "50% 50%" } as React.CSSProperties;
  return (
    <div className="card form">
      <div className="ph"><span>Compare</span><span>{ofView.length} {view} photo{ofView.length === 1 ? "" : "s"}</span></div>
      <div className="grid4">
        <div className="field"><label htmlFor="pv">View</label><select id="pv" value={view} onChange={(e) => setView(e.target.value)}>{views.map((v) => <option key={v} value={v}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="pa">A · before</label><select id="pa" value={a ?? ""} onChange={(e) => setA(Number(e.target.value))}>{ofView.map((p) => <option key={p.id} value={p.id}>{fmt(p.takenAt)}</option>)}</select></div>
        <div className="field"><label htmlFor="pb">B · after</label><select id="pb" value={b ?? ""} onChange={(e) => setB(Number(e.target.value))}>{ofView.map((p) => <option key={p.id} value={p.id}>{fmt(p.takenAt)}</option>)}</select></div>
        <div className="field"><label>Layout</label><div className="seg"><button type="button" className={mode === "side" ? "on" : ""} onClick={() => setMode("side")}>Side by side</button><button type="button" className={mode === "overlay" ? "on" : ""} onClick={() => setMode("overlay")}>Overlay</button></div></div>
      </div>
      <div className="grid4">
        <div className="field"><label htmlFor="op">Overlay blend</label><input id="op" type="range" min={0} max={1} step={0.01} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} disabled={mode !== "overlay"} /></div>
        <div className="field"><label htmlFor="sc">B scale</label><input id="sc" type="range" min={0.8} max={1.25} step={0.005} value={scale} onChange={(e) => setScale(Number(e.target.value))} /></div>
        <div className="field"><label htmlFor="dy">B up / down</label><input id="dy" type="range" min={-20} max={20} step={0.5} value={dy} onChange={(e) => setDy(Number(e.target.value))} /></div>
        <div className="field"><label htmlFor="dx">B left / right</label><input id="dx" type="range" min={-20} max={20} step={0.5} value={dx} onChange={(e) => setDx(Number(e.target.value))} /></div>
      </div>
      <div className="grid4">
        {guides.map((g, i) => <div className="field" key={i}><label htmlFor={`g${i}`}>Guide {i + 1} · {["crown", "shoulders", "hips", "feet"][i]}</label><input id={`g${i}`} type="range" min={0} max={100} step={0.5} value={g} onChange={(e) => setGuides(guides.map((x, j) => (j === i ? Number(e.target.value) : x)))} /></div>)}
      </div>
      <label className="hint" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} /> Show grid</label>
      {pa && pb && (mode === "side" ? (
        <div className="grid2">
          {[pa, pb].map((p, i) => (
            <div key={p.id} style={{ position: "relative", aspectRatio: "3 / 4", background: "var(--bg)", border: "1px solid var(--hl)", borderRadius: 8, overflow: "hidden" }}>
              <Img id={p.id} alt={`${p.view} ${fmt(p.takenAt)}`} style={i === 1 ? nudge : undefined} /><Guides />
              <span className="mlabel" style={{ top: 14, left: 10, transform: "none" }}>{i === 0 ? "A" : "B"} <b>{fmt(p.takenAt)}</b></span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ position: "relative", aspectRatio: "3 / 4", maxWidth: 560, margin: "0 auto", background: "var(--bg)", border: "1px solid var(--hl)", borderRadius: 8, overflow: "hidden", width: "100%" }}>
          <Img id={pa.id} alt={`A ${fmt(pa.takenAt)}`} />
          <Img id={pb.id} alt={`B ${fmt(pb.takenAt)}`} style={{ opacity, mixBlendMode: "normal", ...nudge }} />
          <Guides />
          <span className="mlabel" style={{ top: 14, left: 10, transform: "none" }}>A <b>{fmt(pa.takenAt)}</b> · B <b>{fmt(pb.takenAt)}</b></span>
        </div>
      ))}
      <p className="hint">Line the crown and feet guides up on both photos, then nudge and scale B until the shoulders and hips sit on the same lines. The difference you see is real change, not camera distance.</p>
    </div>
  );
}
