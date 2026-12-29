"use client";

import { useEffect, useRef } from "react";

export interface VitalsProps { restingHr: number | null; systolic: number | null; diastolic: number | null; sleepHours: number | null; spo2: number | null; hrvMs: number | null; steps: number | null; at: string | null }

export function VitalsStrip({ v }: { v: VitalsProps }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const hbRef = useRef<HTMLSpanElement>(null);
  const hrRef = useRef<HTMLElement>(null);
  const bpm = v.restingHr && v.restingHr > 30 ? v.restingHr : 60;
  useEffect(() => {
    const cv = cvRef.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    let raf = 0; const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cs = () => getComputedStyle(document.documentElement);
    let W = 0, H = 0, dpr = 1, ecg = new Float32Array(0), rsp = new Float32Array(0), lastX = -1, lastBeat = -1;
    const start = performance.now(); const sweep = 4.6; const period = 60 / bpm;
    const ecgY = (ph: number) => { const g = (c: number, w: number, a: number) => { const d = (ph - c) / w; return a * Math.exp(-d * d); }; return g(.12, .03, .12) + g(.27, .012, -.10) + g(.30, .011, 1.0) + g(.335, .014, -.26) + g(.56, .055, .28); };
    let visible = true; const io = new IntersectionObserver((es) => es.forEach((e) => { visible = e.isIntersecting; }), { rootMargin: "120px" }); io.observe(cv);
    function resize() { const w = cv!.clientWidth, h = cv!.clientHeight; if (!w || !h) return; dpr = Math.min(window.devicePixelRatio || 1, 2); if (w !== W || h !== H) { W = w; H = h; cv!.width = Math.round(W * dpr); cv!.height = Math.round(H * dpr); ecg = new Float32Array(W).fill(NaN); rsp = new Float32Array(W).fill(NaN); lastX = -1; } }
    const sample = (xi: number, t: number) => { ecg[xi] = ecgY((t / period) % 1); rsp[xi] = Math.sin(t / 4.3 * 6.2831853); };
    function frame(now: number) {
      raf = requestAnimationFrame(frame); if (!visible) return; resize(); if (!W) return;
      const s = cs(); const line = s.getPropertyValue("--acc").trim() || "#0A9FBF", dim = s.getPropertyValue("--lab").trim() || "#888", acc2 = s.getPropertyValue("--acc2").trim() || "#E8553A";
      const t = (now - start) / 1000; let x = Math.floor(((t % sweep) / sweep) * W); if (reduce) x = W - 1;
      if (lastX < 0) { for (let k = 0; k < W; k++) sample(k, t - ((x - k + W) % W) / W * sweep); }
      else if (x !== lastX) { const n = (x - lastX + W) % W; for (let j = 1; j <= n; j++) { const k2 = (lastX + j) % W; sample(k2, t - ((x - k2 + W) % W) / W * sweep); } }
      lastX = x;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0); ctx!.clearRect(0, 0, W, H);
      ctx!.fillStyle = dim; ctx!.globalAlpha = .35; for (let gx = 8; gx < W; gx += 16) for (let gy = 8; gy < H; gy += 16) ctx!.fillRect(gx, gy, 1, 1); ctx!.globalAlpha = 1;
      const midE = H * .44, ampE = H * .30, midR = H * .80, ampR = H * .09, gap = reduce ? 0 : Math.max(14, W * .04);
      ctx!.lineWidth = 1.2; ctx!.strokeStyle = acc2; ctx!.globalAlpha = .55; ctx!.beginPath(); let pen = false;
      for (let i = 0; i < W; i++) { const ahead = (i - x + W) % W; if (ahead > 0 && ahead < gap) { pen = false; continue; } const y = midR - rsp[i] * ampR; if (Number.isNaN(y)) { pen = false; continue; } if (!pen) { ctx!.moveTo(i, y); pen = true; } else ctx!.lineTo(i, y); } ctx!.stroke(); ctx!.globalAlpha = 1;
      ctx!.lineWidth = 1.6; ctx!.lineJoin = "round"; ctx!.strokeStyle = line; const seg = Math.max(8, Math.floor(W / 24));
      for (let s0 = 0; s0 < W; s0 += seg) { const s1 = Math.min(W, s0 + seg); const age = ((x - s0 + W) % W) / W; ctx!.globalAlpha = .25 + .75 * (1 - age); ctx!.beginPath(); pen = false; for (let i = s0; i <= s1 && i < W; i++) { const ah = (i - x + W) % W; if (ah > 0 && ah < gap) { pen = false; continue; } const y = midE - ecg[i] * ampE; if (Number.isNaN(y)) { pen = false; continue; } if (!pen) { ctx!.moveTo(i, y); pen = true; } else ctx!.lineTo(i, y); } ctx!.stroke(); }
      ctx!.globalAlpha = 1;
      if (!reduce) { const cy = midE - ecg[x] * ampE; ctx!.fillStyle = line; ctx!.shadowColor = line; ctx!.shadowBlur = 10; ctx!.beginPath(); ctx!.arc(x, cy, 2.2, 0, 6.2831853); ctx!.fill(); ctx!.shadowBlur = 0; }
      const beat = Math.floor(t / period);
      if (beat !== lastBeat && !reduce) { lastBeat = beat; const hb = hbRef.current; if (hb) { hb.classList.add("on"); setTimeout(() => hb.classList.remove("on"), 160); } if (hrRef.current && beat % 4 === 0 && v.restingHr) hrRef.current.textContent = String(Math.round(bpm) - 1 + Math.floor(Math.random() * 3)); }
    }
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [bpm, v.restingHr]);
  const has = (x: number | null) => x != null && Number.isFinite(x);
  return (
    <div className="vitals">
      <canvas ref={cvRef} className="vcv" aria-label="Live vitals trace" />
      <div className="vrow">
        <div className="vi"><span className="vl"><span ref={hbRef} className="hb">♥</span> HR</span><b ref={hrRef} className="vv">{has(v.restingHr) ? Math.round(v.restingHr!) : "—"}</b><span className="vu">{has(v.restingHr) ? "bpm · resting" : "no reading"}</span></div>
        <div className="vi"><span className="vl">BP</span><b className="vv">{has(v.systolic) && has(v.diastolic) ? `${v.systolic}/${v.diastolic}` : "—"}</b><span className="vu">mmHg</span></div>
        <div className="vi"><span className="vl">Sleep</span><b className="vv">{has(v.sleepHours) ? v.sleepHours!.toFixed(1) : "—"}</b><span className="vu">h · 14-day mean</span></div>
        <div className="vi"><span className="vl">SpO₂</span><b className="vv">{has(v.spo2) ? Math.round(v.spo2!) : "—"}</b><span className="vu">{has(v.spo2) ? "% · 14-day mean" : "not logged"}</span></div>
        <div className="vi"><span className="vl">HRV</span><b className="vv">{has(v.hrvMs) ? Math.round(v.hrvMs!) : "—"}</b><span className="vu">{has(v.hrvMs) ? "ms · 14-day mean" : "not logged"}</span></div>
        <div className="vi"><span className="vl">Logged</span><b className="vv">{v.at ? new Date(v.at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "—"}</b><span className="vu">last check-in</span></div>
      </div>
    </div>
  );
}
