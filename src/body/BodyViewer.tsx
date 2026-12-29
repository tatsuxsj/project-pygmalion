"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { RegionKey } from "@/engine/sheet";
import { parseBody, ringFit, segment, shape, sstep, type BodyData, type RingFit, type Segmentation } from "./mesh";
import { FILL_FRAG, HALO_FRAG, HALO_VERT, LINE_FRAG, MODES, RING_FRAG, RING_VERT, VERT } from "./shaders";
import { MUSCLES, MUSCLE_REGION, RING_DEFS, TOUR } from "./regions";
import { useSelection } from "@/components/selection";

export interface BodyViewerProps {
  sex: "male" | "female";
  /** Change since the previous measurement per tape region, normalised to about −1..1. */
  heat: Partial<Record<RegionKey, number>>;
  /** Callout text per ring region, e.g. "41.6 in". */
  ringLabels: Partial<Record<RegionKey, string>>;
  hasData: boolean;
}

let meshPromise: Promise<{ data: BodyData; seg: Segmentation }> | null = null;
function loadMesh() {
  if (!meshPromise) meshPromise = fetch("/body/pygmalion-body.bin").then((r) => { if (!r.ok) throw new Error(`body ${r.status}`); return r.arrayBuffer(); }).then((buf) => { const data = parseBody(buf); return { data, seg: segment(data) }; });
  return meshPromise;
}

function isDark() {
  const t = document.documentElement.getAttribute("data-theme");
  if (t === "dark") return true; if (t === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);

export function BodyViewer(props: BodyViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labRef = useRef<HTMLDivElement>(null);
  const regionLabelRef = useRef<HTMLElement>(null);
  const sel = useSelection();
  const stateRef = useRef({ props, hover: sel.hover, selected: sel.selected, setHover: sel.setHover, setSelected: sel.setSelected, setTour: sel.setTour });
  stateRef.current = { props, hover: sel.hover, selected: sel.selected, setHover: sel.setHover, setSelected: sel.setSelected, setTour: sel.setTour };

  useEffect(() => {
    const canvasEl = canvasRef.current, lab = labRef.current; if (!canvasEl || !lab) return;
    const canvas: HTMLCanvasElement = canvasEl;
    let disposed = false; let raf = 0; const cleanups: Array<() => void> = [];
    const fail = (msg: string) => { const f = document.createElement("div"); f.className = "nogl"; f.textContent = msg; canvas.parentElement?.appendChild(f); cleanups.push(() => f.remove()); };

    loadMesh().then(({ data, seg }) => {
      if (disposed) return;
      const N = data.n;
      let renderer: THREE.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false, powerPreference: "high-performance" }); }
      catch { fail("WebGL is required for the live 3D body."); return; }
      renderer.setClearColor(0x000000, 0);
      cleanups.push(() => renderer.dispose());
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 20); camera.position.set(0, 0, 2.72); camera.lookAt(0, -0.02, 0);
      const group = new THREE.Group(); scene.add(group);

      const rest = new Float32Array(N * 3), restN = new Float32Array(N * 3), pos = new Float32Array(N * 3), nor = new Float32Array(N * 3);
      const heatArr = new Float32Array(N), selArr = new Float32Array(N);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
      const norAttr = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
      const heatAttr = new THREE.BufferAttribute(heatArr, 1).setUsage(THREE.DynamicDrawUsage);
      const selAttr = new THREE.BufferAttribute(selArr, 1).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("position", posAttr); geo.setAttribute("normal", norAttr); geo.setAttribute("aHeat", heatAttr); geo.setAttribute("aSel", selAttr); geo.setIndex(new THREE.BufferAttribute(data.tris, 1));
      const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute("position", posAttr); lgeo.setAttribute("normal", norAttr); lgeo.setAttribute("aHeat", heatAttr); lgeo.setAttribute("aSel", selAttr); lgeo.setIndex(new THREE.BufferAttribute(data.edges, 1));
      const restGeo = new THREE.BufferGeometry(); const restAttr = new THREE.BufferAttribute(rest, 3); restGeo.setAttribute("position", restAttr); restGeo.setIndex(new THREE.BufferAttribute(data.tris, 1));

      const cfg0 = isDark() ? MODES.dark : MODES.light;
      const U: Record<string, THREE.IUniform> = {
        uMode: { value: cfg0.mode }, uTime: { value: 0 }, uPulse: { value: 1 }, uScan: { value: 0 },
        uGlow: { value: v3(cfg0.glow) }, uCool: { value: v3(cfg0.cool) }, uSelC: { value: v3(cfg0.sel) }, uLine: { value: v3(cfg0.line) },
        uSelRing: { value: -1 }, uHovRing: { value: -1 },
      };
      function applyTheme() { const c = isDark() ? MODES.dark : MODES.light; U.uMode.value = c.mode; (U.uGlow.value as THREE.Vector3).set(c.glow[0], c.glow[1], c.glow[2]); (U.uCool.value as THREE.Vector3).set(c.cool[0], c.cool[1], c.cool[2]); (U.uSelC.value as THREE.Vector3).set(c.sel[0], c.sel[1], c.sel[2]); (U.uLine.value as THREE.Vector3).set(c.line[0], c.line[1], c.line[2]); }
      const mo = new MutationObserver(applyTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      const mq = window.matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", applyTheme);
      cleanups.push(() => { mo.disconnect(); mq.removeEventListener("change", applyTheme); });

      const fill = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FILL_FRAG, transparent: true, depthWrite: true, side: THREE.FrontSide });
      const line = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: LINE_FRAG, transparent: true, depthWrite: false });
      const halo = new THREE.ShaderMaterial({ uniforms: U, vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.BackSide });
      const haloMesh = new THREE.Mesh(geo, halo); haloMesh.renderOrder = 0; group.add(haloMesh);
      const mesh = new THREE.Mesh(geo, fill); mesh.renderOrder = 1; group.add(mesh);
      const lines = new THREE.LineSegments(lgeo, line); lines.renderOrder = 2; group.add(lines);
      cleanups.push(() => { geo.dispose(); lgeo.dispose(); restGeo.dispose(); fill.dispose(); line.dispose(); halo.dispose(); });

      // rings + platform
      const SEG = 72; const ringCount = RING_DEFS.length * SEG * 2 + 2 * SEG * 2 + 24 * 2;
      const ringPos = new Float32Array(ringCount * 3), ringT = new Float32Array(ringCount), ringId = new Float32Array(ringCount);
      const ringGeo = new THREE.BufferGeometry(); const ringPosAttr = new THREE.BufferAttribute(ringPos, 3).setUsage(THREE.DynamicDrawUsage);
      ringGeo.setAttribute("position", ringPosAttr); ringGeo.setAttribute("aT", new THREE.BufferAttribute(ringT, 1)); ringGeo.setAttribute("aRing", new THREE.BufferAttribute(ringId, 1));
      const ringMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false });
      const ringObj = new THREE.LineSegments(ringGeo, ringMat); ringObj.renderOrder = 3; group.add(ringObj);
      cleanups.push(() => { ringGeo.dispose(); ringMat.dispose(); });
      let fits: RingFit[] = [];
      function buildRings() {
        let k = 0; const put = (x: number, y: number, z: number, t: number, id: number) => { ringPos[k * 3] = x; ringPos[k * 3 + 1] = y; ringPos[k * 3 + 2] = z; ringT[k] = t; ringId[k] = id; k++; };
        fits = RING_DEFS.map((rg) => ringFit(rest, N, rg));
        fits.forEach((f, ri) => { for (let s = 0; s < SEG; s++) { const a0 = s / SEG * Math.PI * 2, a1 = (s + 1) / SEG * Math.PI * 2; put(f.cx + Math.cos(a0) * f.rx, f.y, f.cz + Math.sin(a0) * f.rz, s / SEG, ri); put(f.cx + Math.cos(a1) * f.rx, f.y, f.cz + Math.sin(a1) * f.rz, (s + 1) / SEG, ri); } });
        [0.50, 0.58].forEach((R, j) => { for (let s = 0; s < SEG; s++) { const a0 = s / SEG * Math.PI * 2, a1 = (s + 1) / SEG * Math.PI * 2; put(Math.cos(a0) * R, -0.905, Math.sin(a0) * R, s / SEG * (j ? 1 : 0.5), 99); put(Math.cos(a1) * R, -0.905, Math.sin(a1) * R, (s + 1) / SEG * (j ? 1 : 0.5), 99); } });
        for (let tk = 0; tk < 24; tk++) { const a = tk / 24 * Math.PI * 2, r0 = 0.60, r1 = tk % 6 === 0 ? 0.68 : 0.63; put(Math.cos(a) * r0, -0.905, Math.sin(a) * r0, 0.25, 98); put(Math.cos(a) * r1, -0.905, Math.sin(a) * r1, 0.25, 98); }
        ringPosAttr.needsUpdate = true; ringGeo.attributes.aT.needsUpdate = true; ringGeo.attributes.aRing.needsUpdate = true;
      }

      // callouts
      lab.innerHTML = ""; const svgNS = "http://www.w3.org/2000/svg"; const lsvg = document.createElementNS(svgNS, "svg"); lab.appendChild(lsvg);
      const labelEls = RING_DEFS.map(() => { const d = document.createElement("div"); d.className = "mlabel"; d.innerHTML = "<span></span> <b></b>"; lab.appendChild(d); const ln = document.createElementNS(svgNS, "line"); ln.setAttribute("stroke", "currentColor"); ln.setAttribute("stroke-width", "1"); lsvg.appendChild(ln); const dot = document.createElementNS(svgNS, "circle"); dot.setAttribute("r", "2"); dot.setAttribute("fill", "currentColor"); lsvg.appendChild(dot); return { el: d, ln, dot }; });

      // state
      let fem = stateRef.current.props.sex === "female" ? 1 : 0, femTarget = fem, dirty = true;
      let drag = 0, dragging = false, lastX = 0, vel = 0, downX = 0, downY = 0, moved = false;
      let hoverPending: THREE.Vector2 | null = null; let lastHover = -1, lastSelected = -1, lastTour = -1, lastHeatKey = "";
      const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
      const toNdc = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
      const pick = (v: THREE.Vector2) => { ray.setFromCamera(v, camera); const hits = ray.intersectObject(mesh, false); if (!hits.length || !hits[0].face) return -1; return seg.regionOf[hits[0].face.a]; };
      const ringFor = (r: number) => { const key = r >= 0 ? MUSCLE_REGION[r] : null; if (!key) return -1; const i = RING_DEFS.findIndex((d) => d.k === key); return i; };
      const onDown = (e: PointerEvent) => { dragging = true; moved = false; downX = lastX = e.clientX; downY = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch {} canvas.style.cursor = "grabbing"; };
      const onMove = (e: PointerEvent) => { if (dragging) { const dx = e.clientX - lastX; lastX = e.clientX; if (Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > 4) moved = true; if (moved) { drag += dx * 0.012; vel = dx * 0.012; } } else { toNdc(e); hoverPending = ndc.clone(); } };
      const onUp = (e: PointerEvent) => { const wasDrag = moved; dragging = false; canvas.style.cursor = "grab"; if (!wasDrag && e.type === "pointerup") { toNdc(e); const r = pick(ndc); const cur = stateRef.current.selected; const next = r === cur || r < 0 || !MUSCLE_REGION[r] ? null : r; stateRef.current.setSelected(next); } };
      const onLeave = () => { hoverPending = null; if (stateRef.current.hover != null) stateRef.current.setHover(null); };
      canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp); canvas.addEventListener("pointerleave", onLeave);
      cleanups.push(() => { canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); canvas.removeEventListener("pointerleave", onLeave); });

      let visible = true; const io = new IntersectionObserver((es) => es.forEach((x) => { visible = x.isIntersecting; }), { rootMargin: "120px" }); io.observe(canvas); cleanups.push(() => io.disconnect());
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // articulation weights
      const wHead = new Float32Array(N), wArm = new Float32Array(N), wBreath = new Float32Array(N), sideX = new Float32Array(N);
      function rebuildRest() {
        shape(data, rest, fem); restAttr.needsUpdate = true; restGeo.computeVertexNormals(); restN.set(restGeo.attributes.normal.array as Float32Array);
        for (let i = 0; i < N; i++) { const x = rest[i * 3], y = rest[i * 3 + 1], ax = Math.abs(x); wHead[i] = sstep(0.54, 0.64, y); wArm[i] = sstep(0.16, 0.26, ax) * (1 - sstep(0.56, 0.62, y)) * (y > 0.1 ? 1 : sstep(0.30, 0.42, ax)); wBreath[i] = sstep(0.08, 0.2, y) * (1 - sstep(0.5, 0.58, y)) * (1 - sstep(0.18, 0.26, ax)); sideX[i] = x < 0 ? -1 : 1; }
        buildRings();
      }
      function deform(t: number) {
        const br = reduce ? 0 : 0.012 * Math.sin(t * 1.1);
        const yaw = reduce ? 0 : 0.16 * Math.sin(t * 0.37) + 0.05 * Math.sin(t * 0.9), pitch = reduce ? 0 : 0.05 * Math.sin(t * 0.53 + 1);
        const swing = reduce ? 0 : 0.05 * Math.sin(t * 0.6), abd = -0.38 + (reduce ? 0 : 0.025 * Math.sin(t * 0.9 + 0.7));
        const shift = reduce ? 0 : 0.01 * Math.sin(t * 0.45);
        for (let i = 0; i < N; i++) {
          const i3 = i * 3; let x = rest[i3], y = rest[i3 + 1], z = rest[i3 + 2], nx = restN[i3], ny = restN[i3 + 1], nz = restN[i3 + 2];
          const wb = wBreath[i]; if (wb > 0) { const s = 1 + br * wb; x *= s; z *= s; }
          const wh = wHead[i]; if (wh > 0) { const py = y - 0.56; const a1 = yaw * wh, c1 = Math.cos(a1), s1 = Math.sin(a1); const rx = x * c1 + z * s1, rz = -x * s1 + z * c1; x = rx; z = rz; const rnx = nx * c1 + nz * s1, rnz = -nx * s1 + nz * c1; nx = rnx; nz = rnz; const a2 = pitch * wh, c2 = Math.cos(a2), s2 = Math.sin(a2); const ry = py * c2 - z * s2, rz2 = py * s2 + z * c2; y = ry + 0.56; z = rz2; const rny = ny * c2 - nz * s2, rnz2 = ny * s2 + nz * c2; ny = rny; nz = rnz2; }
          const wa = wArm[i]; if (wa > 0) { const sd = sideX[i]; const px = x - sd * 0.19; let py2 = y - 0.50; const a3 = swing * wa, c3 = Math.cos(a3), s3 = Math.sin(a3); const ry3 = py2 * c3 - z * s3, rz3 = py2 * s3 + z * c3; py2 = ry3; z = rz3; const rny3 = ny * c3 - nz * s3, rnz3 = ny * s3 + nz * c3; ny = rny3; nz = rnz3; const a4 = abd * wa * sd, c4 = Math.cos(a4), s4 = Math.sin(a4); const rx4 = px * c4 - py2 * s4, ry4 = px * s4 + py2 * c4; x = rx4 + sd * 0.19; y = ry4 + 0.50; const rnx4 = nx * c4 - ny * s4, rny4 = nx * s4 + ny * c4; nx = rnx4; ny = rny4; }
          x += shift * (y + 0.9) / 1.8;
          pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z; nor[i3] = nx; nor[i3 + 1] = ny; nor[i3 + 2] = nz;
        }
        posAttr.needsUpdate = true; norAttr.needsUpdate = true;
      }
      function paintHeat() {
        const h = stateRef.current.props.heat; const vals = new Float32Array(MUSCLES.length);
        for (let r = 0; r < MUSCLES.length; r++) { const key = MUSCLE_REGION[r]; vals[r] = key && h[key] != null ? Math.max(-1, Math.min(1, h[key] as number)) : 0; }
        for (let i = 0; i < N; i++) { let v = 0; for (let r = 0; r < MUSCLES.length; r++) if (vals[r] !== 0) v += vals[r] * seg.masks[r][i]; heatArr[i] = v; }
        heatAttr.needsUpdate = true;
      }
      function paintTour(r0: number, r1: number, frc: number, pulse: number) {
        const m0 = seg.masks[r0], m1 = seg.masks[r1];
        for (let i = 0; i < N; i++) heatArr[i] = ((1 - frc) * m0[i] + frc * m1[i]) * pulse;
        heatAttr.needsUpdate = true;
      }
      function paintSel(r: number) { const m = r >= 0 ? seg.masks[r] : null; for (let i = 0; i < N; i++) selArr[i] = m ? m[i] : 0; selAttr.needsUpdate = true; }

      let w = 0, h = 0; const start = performance.now(); const tmp = new THREE.Vector3();
      function resize() { const cw = canvas.clientWidth, ch = canvas.clientHeight; if (!cw || !ch) return; if (cw !== w || ch !== h) { w = cw; h = ch; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); lsvg.setAttribute("viewBox", `0 0 ${cw} ${ch}`); } }
      function placeLabels() {
        const { hover, selected, props: p } = stateRef.current;
        fits.forEach((f, ri) => {
          const rg = RING_DEFS[ri]; const L = labelEls[ri]; let best: [number, number] | null = null; let bx = rg.side > 0 ? -1e9 : 1e9;
          for (let s = 0; s < SEG; s += 3) { const a = s / SEG * Math.PI * 2; tmp.set(f.cx + Math.cos(a) * f.rx, f.y, f.cz + Math.sin(a) * f.rz); group.localToWorld(tmp); tmp.project(camera); const sx = (tmp.x + 1) / 2 * w, sy = (1 - tmp.y) / 2 * h; if (rg.side > 0 ? sx > bx : sx < bx) { bx = sx; best = [sx, sy]; } }
          if (!best) return; const ly = Math.min(Math.max(best[1], 28), h - 40);
          const selKey = selected != null ? MUSCLE_REGION[selected] : null, hovKey = hover != null ? MUSCLE_REGION[hover] : null;
          const on = selKey === rg.k || (selected == null && hovKey === rg.k);
          L.el.classList.toggle("on", on); L.el.style.left = rg.side > 0 ? "auto" : "10px"; L.el.style.right = rg.side > 0 ? "10px" : "auto"; L.el.style.top = `${ly}px`;
          (L.el.firstElementChild as HTMLElement).textContent = rg.label; (L.el.lastElementChild as HTMLElement).textContent = p.ringLabels[rg.k] ?? "—";
          const ex = rg.side > 0 ? w - 10 - L.el.offsetWidth - 6 : 10 + L.el.offsetWidth + 6;
          L.ln.setAttribute("x1", String(best[0])); L.ln.setAttribute("y1", String(best[1])); L.ln.setAttribute("x2", String(ex)); L.ln.setAttribute("y2", String(ly)); L.dot.setAttribute("cx", String(best[0])); L.dot.setAttribute("cy", String(best[1]));
        });
      }
      function frame(now: number) {
        raf = requestAnimationFrame(frame); if (!visible) return; resize(); if (!w) return;
        const st = stateRef.current; const t = (now - start) / 1000;
        if (!dragging) { vel *= 0.92; drag += vel; }
        femTarget = st.props.sex === "female" ? 1 : 0;
        if (Math.abs(fem - femTarget) > 0.001) { fem += (femTarget - fem) * 0.08; dirty = true; } else if (fem !== femTarget) { fem = femTarget; dirty = true; }
        if (dirty) { rebuildRest(); dirty = false; }
        deform(t);
        group.rotation.y = drag + (reduce ? 0 : 0.42 * Math.sin(t * 0.22));
        if (hoverPending) { const hr = pick(hoverPending); hoverPending = null; const cur = st.hover ?? -1; if (hr !== cur) st.setHover(hr >= 0 ? hr : null); canvas.style.cursor = dragging ? "grabbing" : hr >= 0 && MUSCLE_REGION[hr] ? "pointer" : "grab"; }
        const pulse = reduce ? 1 : 0.75 + 0.25 * Math.sin(t * 3.0); U.uPulse.value = pulse;
        const selected = st.selected ?? -1, hover = st.hover ?? -1;
        if (st.props.hasData) {
          const key = JSON.stringify(st.props.heat); if (key !== lastHeatKey) { lastHeatKey = key; paintHeat(); }
          if (lastTour !== -2) { lastTour = -2; st.setTour(null); }
        } else {
          const phase = reduce ? 0 : (t / 2.6) % TOUR.length; const i0 = Math.floor(phase), frc = phase - i0; const r0 = TOUR[i0], r1 = TOUR[(i0 + 1) % TOUR.length];
          paintTour(r0, r1, frc, pulse); const tr = frc < 0.5 ? r0 : r1; if (tr !== lastTour) { lastTour = tr; st.setTour(tr); }
        }
        const selR = selected >= 0 ? selected : hover;
        if (selR !== lastSelected) { lastSelected = selR; paintSel(selR); U.uSelRing.value = selected >= 0 ? ringFor(selected) : -1; U.uHovRing.value = selected < 0 ? ringFor(hover) : -1; }
        if (hover !== lastHover) { lastHover = hover; }
        if (regionLabelRef.current) { const show = selected >= 0 ? selected : hover >= 0 ? hover : lastTour >= 0 ? lastTour : -1; regionLabelRef.current.textContent = show >= 0 ? MUSCLES[show] + (selected >= 0 ? " · pinned" : "") : "hover a muscle"; }
        U.uTime.value = reduce ? 0 : t; U.uScan.value = reduce ? 0.25 : -0.95 + ((t * 0.33) % 2.0);
        renderer.render(scene, camera);
        placeLabels();
      }
      raf = requestAnimationFrame(frame);
    }).catch(() => { if (!disposed) fail("The body model could not be loaded."); });

    return () => { disposed = true; cancelAnimationFrame(raf); cleanups.forEach((c) => c()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mbody">
      <canvas ref={canvasRef} aria-label="Live 3D body" />
      <div ref={labRef} className="mlabels" />
      <div className="hud top"><span>{props.hasData ? "Scan shell · heatmap" : "Scan shell · tour"}</span><span>drag to rotate · click a muscle</span></div>
      {props.hasData && <div className="leg"><i /><span>circumference up · down vs previous</span></div>}
      <div className="hud bot"><span>Region <b ref={regionLabelRef}>hover a muscle</b></span><span>{props.sex === "female" ? "female base" : "male base"}</span></div>
    </div>
  );
}
