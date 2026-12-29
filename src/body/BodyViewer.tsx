"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { RegionKey, Snapshot } from "@/engine/sheet";
import type { BodyShapeParams } from "@/engine/bodyshape";
import { fitGirths, parseBody, ringFit, sculpt, segment, shape, sstep, type BodyData, type RingFit, type Segmentation } from "./mesh";
import { FILL_FRAG, GHOST_COLORS, GHOST_FILL_FRAG, GHOST_LINE_FRAG, GHOST_VERT, HALO_FRAG, HALO_VERT, LINE_FRAG, MODES, RING_FRAG, RING_VERT, VERT } from "./shaders";
import { MUSCLES, MUSCLE_REGION, RING_DEFS, TOUR } from "./regions";
import { useSelection } from "@/components/selection";

export type HeatMode = "change" | "grecian" | "symmetry";
export interface BodyViewerProps {
  shape: BodyShapeParams;
  snapshots: Snapshot[];
  heats: Record<HeatMode, Partial<Record<RegionKey, number>>>;
  ringLabels: Partial<Record<RegionKey, string>>;
  units: "imperial" | "metric";
}

let meshPromise: Promise<{ data: BodyData; seg: Segmentation }> | null = null;
function loadMesh() {
  if (!meshPromise) meshPromise = fetch("/body/pygmalion-body.bin").then((r) => { if (!r.ok) throw new Error(`body ${r.status}`); return r.arrayBuffer(); }).then((buf) => { const data = parseBody(buf); return { data, seg: segment(data) }; });
  return meshPromise;
}
function isDark() { const t = document.documentElement.getAttribute("data-theme"); if (t === "dark") return true; if (t === "light") return false; return window.matchMedia("(prefers-color-scheme: dark)").matches; }
const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const kgToLb = (kg: number) => kg / 0.45359237;

export function BodyViewer(props: BodyViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labRef = useRef<HTMLDivElement>(null);
  const regionLabelRef = useRef<HTMLElement>(null);
  const sel = useSelection();
  const [ghostIdx, setGhostIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<HeatMode>("change");
  const heat = props.heats[mode]; const hasData = Object.values(heat).some((v) => v != null);
  const stateRef = useRef({ props, heat, hasData, ghostIdx, hover: sel.hover, selected: sel.selected, setHover: sel.setHover, setSelected: sel.setSelected, setTour: sel.setTour });
  stateRef.current = { props, heat, hasData, ghostIdx, hover: sel.hover, selected: sel.selected, setHover: sel.setHover, setSelected: sel.setSelected, setTour: sel.setTour };

  useEffect(() => {
    const canvasEl = canvasRef.current, lab = labRef.current; if (!canvasEl || !lab) return;
    const canvas: HTMLCanvasElement = canvasEl;
    let disposed = false; let raf = 0; const cleanups: Array<() => void> = [];
    const fail = (msg: string) => { const f = document.createElement("div"); f.className = "nogl"; f.textContent = msg; canvas.parentElement?.appendChild(f); cleanups.push(() => f.remove()); };

    loadMesh().then(({ data, seg }) => {
      if (disposed) return;
      const N = data.n;
      let renderer: THREE.WebGLRenderer;
      try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" }); }
      catch { fail("WebGL is required for the live 3D body."); return; }
      renderer.setClearColor(0x000000, 0); cleanups.push(() => renderer.dispose());
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 20); camera.position.set(0, 0, 2.72); camera.lookAt(0, -0.02, 0);
      const group = new THREE.Group(); scene.add(group);

      // main body buffers
      const rest = new Float32Array(N * 3), restN = new Float32Array(N * 3), pos = new Float32Array(N * 3), nor = new Float32Array(N * 3);
      const heatArr = new Float32Array(N), selArr = new Float32Array(N);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), norAttr = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
      const heatAttr = new THREE.BufferAttribute(heatArr, 1).setUsage(THREE.DynamicDrawUsage), selAttr = new THREE.BufferAttribute(selArr, 1).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("position", posAttr); geo.setAttribute("normal", norAttr); geo.setAttribute("aHeat", heatAttr); geo.setAttribute("aSel", selAttr); geo.setIndex(new THREE.BufferAttribute(data.tris, 1));
      const lgeo = new THREE.BufferGeometry(); lgeo.setAttribute("position", posAttr); lgeo.setAttribute("normal", norAttr); lgeo.setAttribute("aHeat", heatAttr); lgeo.setAttribute("aSel", selAttr); lgeo.setIndex(new THREE.BufferAttribute(data.edges, 1));
      const restGeo = new THREE.BufferGeometry(); const restAttr = new THREE.BufferAttribute(rest, 3); restGeo.setAttribute("position", restAttr); restGeo.setIndex(new THREE.BufferAttribute(data.tris, 1));
      // ghost buffers
      const grest = new Float32Array(N * 3), grestN = new Float32Array(N * 3), gpos = new Float32Array(N * 3), gnor = new Float32Array(N * 3);
      const gposAttr = new THREE.BufferAttribute(gpos, 3).setUsage(THREE.DynamicDrawUsage), gnorAttr = new THREE.BufferAttribute(gnor, 3).setUsage(THREE.DynamicDrawUsage);
      const ggeo = new THREE.BufferGeometry(); ggeo.setAttribute("position", gposAttr); ggeo.setAttribute("normal", gnorAttr); ggeo.setIndex(new THREE.BufferAttribute(data.tris, 1));
      const glgeo = new THREE.BufferGeometry(); glgeo.setAttribute("position", gposAttr); glgeo.setAttribute("normal", gnorAttr); glgeo.setIndex(new THREE.BufferAttribute(data.edges, 1));
      const grestGeo = new THREE.BufferGeometry(); const grestAttr = new THREE.BufferAttribute(grest, 3); grestGeo.setAttribute("position", grestAttr); grestGeo.setIndex(new THREE.BufferAttribute(data.tris, 1));

      const cfg0 = isDark() ? MODES.dark : MODES.light;
      const U: Record<string, THREE.IUniform> = {
        uMode: { value: cfg0.mode }, uTime: { value: 0 }, uPulse: { value: 1 }, uScan: { value: 0 },
        uGlow: { value: v3(cfg0.glow) }, uCool: { value: v3(cfg0.cool) }, uSelC: { value: v3(cfg0.sel) }, uLine: { value: v3(cfg0.line) },
        uSelRing: { value: -1 }, uHovRing: { value: -1 },
      };
      const GU: Record<string, THREE.IUniform> = { uGhostC: { value: v3(isDark() ? GHOST_COLORS.dark : GHOST_COLORS.light) }, uGhostA: { value: 1 } };
      const setV = (u: THREE.IUniform, a: readonly number[]) => (u.value as THREE.Vector3).set(a[0], a[1], a[2]);
      function applyTheme() { const d = isDark(); const c = d ? MODES.dark : MODES.light; U.uMode.value = c.mode; halo.blending = d ? THREE.AdditiveBlending : THREE.NormalBlending; halo.needsUpdate = true; setV(U.uGlow, c.glow); setV(U.uCool, c.cool); setV(U.uSelC, c.sel); setV(U.uLine, c.line); setV(GU.uGhostC, d ? GHOST_COLORS.dark : GHOST_COLORS.light); }
      const mo = new MutationObserver(applyTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      const mq = window.matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", applyTheme);
      cleanups.push(() => { mo.disconnect(); mq.removeEventListener("change", applyTheme); });

      const fill = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FILL_FRAG, transparent: true, depthWrite: true, side: THREE.FrontSide });
      const line = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: LINE_FRAG, transparent: true, depthWrite: false });
      const halo = new THREE.ShaderMaterial({ uniforms: U, vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: isDark() ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.BackSide });
      const gfill = new THREE.ShaderMaterial({ uniforms: GU, vertexShader: GHOST_VERT, fragmentShader: GHOST_FILL_FRAG, transparent: true, depthWrite: false, side: THREE.FrontSide });
      const gline = new THREE.ShaderMaterial({ uniforms: GU, vertexShader: GHOST_VERT, fragmentShader: GHOST_LINE_FRAG, transparent: true, depthWrite: false });
      const haloMesh = new THREE.Mesh(geo, halo); haloMesh.renderOrder = 0; group.add(haloMesh);
      const mesh = new THREE.Mesh(geo, fill); mesh.renderOrder = 1; group.add(mesh);
      const lines = new THREE.LineSegments(lgeo, line); lines.renderOrder = 2; group.add(lines);
      const gmesh = new THREE.Mesh(ggeo, gfill); gmesh.renderOrder = 4; gmesh.visible = false; group.add(gmesh);
      const glines = new THREE.LineSegments(glgeo, gline); glines.renderOrder = 5; glines.visible = false; group.add(glines);
      cleanups.push(() => { [geo, lgeo, restGeo, ggeo, glgeo, grestGeo].forEach((g) => g.dispose()); [fill, line, halo, gfill, gline].forEach((m) => m.dispose()); });

      // rings + platform
      const SEG = 72; const ringCount = RING_DEFS.length * SEG * 2 + 2 * SEG * 2 + 24 * 2;
      const ringPos = new Float32Array(ringCount * 3), ringT = new Float32Array(ringCount), ringId = new Float32Array(ringCount);
      const ringGeo = new THREE.BufferGeometry(); const ringPosAttr = new THREE.BufferAttribute(ringPos, 3).setUsage(THREE.DynamicDrawUsage);
      ringGeo.setAttribute("position", ringPosAttr); ringGeo.setAttribute("aT", new THREE.BufferAttribute(ringT, 1)); ringGeo.setAttribute("aRing", new THREE.BufferAttribute(ringId, 1));
      const ringMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false });
      const ringObj = new THREE.LineSegments(ringGeo, ringMat); ringObj.renderOrder = 3; group.add(ringObj);
      cleanups.push(() => { ringGeo.dispose(); ringMat.dispose(); });
      let fits: RingFit[] = [];
      function buildRings(hs: number) {
        let k = 0; const put = (x: number, y: number, z: number, t: number, id: number) => { ringPos[k * 3] = x; ringPos[k * 3 + 1] = y; ringPos[k * 3 + 2] = z; ringT[k] = t; ringId[k] = id; k++; };
        fits = RING_DEFS.map((rg) => ringFit(rest, N, { y: rg.y * hs, part: rg.part }, seg.regionOf, seg.edges));
        fits.forEach((f, ri) => { for (let s = 0; s < SEG; s++) { const a0 = s / SEG * Math.PI * 2, a1 = (s + 1) / SEG * Math.PI * 2; put(f.cx + Math.cos(a0) * f.rx, f.y, f.cz + Math.sin(a0) * f.rz, s / SEG, ri); put(f.cx + Math.cos(a1) * f.rx, f.y, f.cz + Math.sin(a1) * f.rz, (s + 1) / SEG, ri); } });
        [0.50, 0.58].forEach((R, j) => { for (let s = 0; s < SEG; s++) { const a0 = s / SEG * Math.PI * 2, a1 = (s + 1) / SEG * Math.PI * 2; put(Math.cos(a0) * R, -0.905, Math.sin(a0) * R, s / SEG * (j ? 1 : 0.5), 99); put(Math.cos(a1) * R, -0.905, Math.sin(a1) * R, (s + 1) / SEG * (j ? 1 : 0.5), 99); } });
        for (let tk = 0; tk < 24; tk++) { const a = tk / 24 * Math.PI * 2, r0 = 0.60, r1 = tk % 6 === 0 ? 0.68 : 0.63; put(Math.cos(a) * r0, -0.905, Math.sin(a) * r0, 0.25, 98); put(Math.cos(a) * r1, -0.905, Math.sin(a) * r1, 0.25, 98); }
        ringPosAttr.needsUpdate = true; ringGeo.attributes.aT.needsUpdate = true; ringGeo.attributes.aRing.needsUpdate = true;
      }

      // callouts
      lab.innerHTML = ""; const svgNS = "http://www.w3.org/2000/svg"; const lsvg = document.createElementNS(svgNS, "svg"); lab.appendChild(lsvg);
      const labelEls = RING_DEFS.map(() => { const d = document.createElement("div"); d.className = "mlabel"; d.innerHTML = "<span></span> <b></b>"; lab.appendChild(d); const ln = document.createElementNS(svgNS, "line"); ln.setAttribute("stroke", "currentColor"); ln.setAttribute("stroke-width", "1"); lsvg.appendChild(ln); const dot = document.createElementNS(svgNS, "circle"); dot.setAttribute("r", "2"); dot.setAttribute("fill", "currentColor"); lsvg.appendChild(dot); return { el: d, ln, dot }; });

      // interaction
      let drag = 0, dragging = false, lastX = 0, vel = 0, downX = 0, downY = 0, moved = false;
      let hoverPending: THREE.Vector2 | null = null; let lastSelected = -1, lastTour = -1, lastHeatKey = "", lastShapeKey = "", lastGhostKey = "";
      const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
      const toNdc = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
      const pick = (v: THREE.Vector2) => { ray.setFromCamera(v, camera); const hits = ray.intersectObject(mesh, false); if (!hits.length || !hits[0].face) return -1; return seg.regionOf[hits[0].face.a]; };
      const ringFor = (r: number) => { const key = r >= 0 ? MUSCLE_REGION[r] : null; return key ? RING_DEFS.findIndex((d) => d.k === key) : -1; };
      const onDown = (e: PointerEvent) => { dragging = true; moved = false; downX = lastX = e.clientX; downY = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch {} canvas.style.cursor = "grabbing"; };
      const onMove = (e: PointerEvent) => { if (dragging) { const dx = e.clientX - lastX; lastX = e.clientX; if (Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > 4) moved = true; if (moved) { drag += dx * 0.012; vel = dx * 0.012; } } else { toNdc(e); hoverPending = ndc.clone(); } };
      const onUp = (e: PointerEvent) => { const wasDrag = moved; dragging = false; canvas.style.cursor = "grab"; if (!wasDrag && e.type === "pointerup") { toNdc(e); const r = pick(ndc); const cur = stateRef.current.selected; stateRef.current.setSelected(r === cur || r < 0 || !MUSCLE_REGION[r] ? null : r); } };
      const onLeave = () => { hoverPending = null; if (stateRef.current.hover != null) stateRef.current.setHover(null); };
      canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp); canvas.addEventListener("pointerleave", onLeave);
      cleanups.push(() => { canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); canvas.removeEventListener("pointerleave", onLeave); });
      let visible = true; const io = new IntersectionObserver((es) => es.forEach((x) => { visible = x.isIntersecting; }), { rootMargin: "120px" }); io.observe(canvas); cleanups.push(() => io.disconnect());
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      // shape and articulation
      const wHead = new Float32Array(N), wArm = new Float32Array(N), wBreath = new Float32Array(N), sideX = new Float32Array(N);
      function buildShape(target: Float32Array, targetN: Float32Array, tgeo: THREE.BufferGeometry, tattr: THREE.BufferAttribute, p: BodyShapeParams) {
        shape(data, target, p); sculpt(target, N, seg, p.fem, p.heightScale); fitGirths(target, N, p, seg); tattr.needsUpdate = true; tgeo.computeVertexNormals(); targetN.set(tgeo.attributes.normal.array as Float32Array);
      }
      function rebuildRest(p: BodyShapeParams) {
        buildShape(rest, restN, restGeo, restAttr, p); const hs = p.heightScale;
        for (let i = 0; i < N; i++) { const x = rest[i * 3], y = rest[i * 3 + 1] / hs, ax = Math.abs(x) / hs; wHead[i] = sstep(0.54, 0.64, y); wArm[i] = sstep(0.16, 0.26, ax) * (1 - sstep(0.56, 0.62, y)) * (y > 0.1 ? 1 : sstep(0.30, 0.42, ax)); wBreath[i] = sstep(0.08, 0.2, y) * (1 - sstep(0.5, 0.58, y)) * (1 - sstep(0.18, 0.26, ax)); sideX[i] = x < 0 ? -1 : 1; }
        buildRings(hs);
      }
      function deform(t: number, R: Float32Array, RN: Float32Array, P: Float32Array, PN: Float32Array, hs: number) {
        const br = reduce ? 0 : 0.012 * Math.sin(t * 1.1);
        const yaw = reduce ? 0 : 0.16 * Math.sin(t * 0.37) + 0.05 * Math.sin(t * 0.9), pitch = reduce ? 0 : 0.05 * Math.sin(t * 0.53 + 1);
        const swing = reduce ? 0 : 0.05 * Math.sin(t * 0.6), abd = -0.38 + (reduce ? 0 : 0.025 * Math.sin(t * 0.9 + 0.7));
        const shift = reduce ? 0 : 0.01 * Math.sin(t * 0.45); const neckY = 0.56 * hs, shY = 0.50 * hs, shX = 0.19 * hs;
        for (let i = 0; i < N; i++) {
          const i3 = i * 3; let x = R[i3], y = R[i3 + 1], z = R[i3 + 2], nx = RN[i3], ny = RN[i3 + 1], nz = RN[i3 + 2];
          const wb = wBreath[i]; if (wb > 0) { const s = 1 + br * wb; x *= s; z *= s; }
          const wh = wHead[i]; if (wh > 0) { const py = y - neckY; const a1 = yaw * wh, c1 = Math.cos(a1), s1 = Math.sin(a1); const rx = x * c1 + z * s1, rz = -x * s1 + z * c1; x = rx; z = rz; const rnx = nx * c1 + nz * s1, rnz = -nx * s1 + nz * c1; nx = rnx; nz = rnz; const a2 = pitch * wh, c2 = Math.cos(a2), s2 = Math.sin(a2); const ry = py * c2 - z * s2, rz2 = py * s2 + z * c2; y = ry + neckY; z = rz2; const rny = ny * c2 - nz * s2, rnz2 = ny * s2 + nz * c2; ny = rny; nz = rnz2; }
          const wa = wArm[i]; if (wa > 0) { const sd = sideX[i]; const px = x - sd * shX; let py2 = y - shY; const a3 = swing * wa, c3 = Math.cos(a3), s3 = Math.sin(a3); const ry3 = py2 * c3 - z * s3, rz3 = py2 * s3 + z * c3; py2 = ry3; z = rz3; const rny3 = ny * c3 - nz * s3, rnz3 = ny * s3 + nz * c3; ny = rny3; nz = rnz3; const a4 = abd * wa * sd, c4 = Math.cos(a4), s4 = Math.sin(a4); const rx4 = px * c4 - py2 * s4, ry4 = px * s4 + py2 * c4; x = rx4 + sd * shX; y = ry4 + shY; const rnx4 = nx * c4 - ny * s4, rny4 = nx * s4 + ny * c4; nx = rnx4; ny = rny4; }
          x += shift * (y + 0.9) / 1.8;
          P[i3] = x; P[i3 + 1] = y; P[i3 + 2] = z; PN[i3] = nx; PN[i3 + 1] = ny; PN[i3 + 2] = nz;
        }
      }
      function paintHeat() { const h = stateRef.current.heat; const vals = new Float32Array(MUSCLES.length); for (let r = 0; r < MUSCLES.length; r++) { const key = MUSCLE_REGION[r]; vals[r] = key && h[key] != null ? Math.max(-1, Math.min(1, h[key] as number)) : 0; } for (let i = 0; i < N; i++) { let v = 0; for (let r = 0; r < MUSCLES.length; r++) if (vals[r] !== 0) v += vals[r] * seg.masks[r][i]; heatArr[i] = v; } heatAttr.needsUpdate = true; }
      function paintTour(r0: number, r1: number, frc: number, pulse: number) { const m0 = seg.masks[r0], m1 = seg.masks[r1]; for (let i = 0; i < N; i++) heatArr[i] = ((1 - frc) * m0[i] + frc * m1[i]) * pulse; heatAttr.needsUpdate = true; }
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
          L.el.classList.toggle("on", selKey === rg.k || (selected == null && hovKey === rg.k)); L.el.style.left = rg.side > 0 ? "auto" : "10px"; L.el.style.right = rg.side > 0 ? "10px" : "auto"; L.el.style.top = `${ly}px`;
          (L.el.firstElementChild as HTMLElement).textContent = rg.label; (L.el.lastElementChild as HTMLElement).textContent = p.ringLabels[rg.k] ?? "—";
          const ex = rg.side > 0 ? w - 10 - L.el.offsetWidth - 6 : 10 + L.el.offsetWidth + 6;
          L.ln.setAttribute("x1", String(best[0])); L.ln.setAttribute("y1", String(best[1])); L.ln.setAttribute("x2", String(ex)); L.ln.setAttribute("y2", String(ly)); L.dot.setAttribute("cx", String(best[0])); L.dot.setAttribute("cy", String(best[1]));
        });
      }
      function frame(now: number) {
        raf = requestAnimationFrame(frame); if (!visible) return; resize(); if (!w) return;
        const st = stateRef.current; const t = (now - start) / 1000; const p = st.props.shape;
        if (!dragging) { vel *= 0.92; drag += vel; }
        const shapeKey = JSON.stringify(p); if (shapeKey !== lastShapeKey) { lastShapeKey = shapeKey; rebuildRest(p); }
        const ghost = st.ghostIdx != null ? st.props.snapshots[st.ghostIdx] ?? null : null;
        const ghostKey = ghost ? JSON.stringify(ghost.params) : ""; if (ghostKey !== lastGhostKey) { lastGhostKey = ghostKey; if (ghost) buildShape(grest, grestN, grestGeo, grestAttr, ghost.params); gmesh.visible = glines.visible = !!ghost; }
        deform(t, rest, restN, pos, nor, p.heightScale); posAttr.needsUpdate = true; norAttr.needsUpdate = true;
        if (ghost) { deform(t, grest, grestN, gpos, gnor, ghost.params.heightScale); gposAttr.needsUpdate = true; gnorAttr.needsUpdate = true; }
        group.rotation.y = drag + (reduce ? 0 : 0.42 * Math.sin(t * 0.22));
        if (hoverPending) { const hr = pick(hoverPending); hoverPending = null; const cur = st.hover ?? -1; if (hr !== cur) st.setHover(hr >= 0 ? hr : null); canvas.style.cursor = dragging ? "grabbing" : hr >= 0 && MUSCLE_REGION[hr] ? "pointer" : "grab"; }
        const pulse = reduce ? 1 : 0.75 + 0.25 * Math.sin(t * 3.0); U.uPulse.value = pulse;
        const selected = st.selected ?? -1, hover = st.hover ?? -1;
        if (st.hasData) { const key = JSON.stringify(st.heat); if (key !== lastHeatKey) { lastHeatKey = key; paintHeat(); } if (lastTour !== -2) { lastTour = -2; st.setTour(null); } }
        else { const phase = reduce ? 0 : ((((t / 2.6) % TOUR.length) + TOUR.length) % TOUR.length); /* the first rAF stamp can precede start, so keep the phase non-negative */ const i0 = Math.floor(phase), frc = phase - i0; const r0 = TOUR[i0], r1 = TOUR[(i0 + 1) % TOUR.length]; paintTour(r0, r1, frc, pulse); const tr = frc < 0.5 ? r0 : r1; if (tr !== lastTour) { lastTour = tr; st.setTour(tr); } }
        const selR = selected >= 0 ? selected : hover;
        if (selR !== lastSelected) { lastSelected = selR; paintSel(selR); U.uSelRing.value = selected >= 0 ? ringFor(selected) : -1; U.uHovRing.value = selected < 0 ? ringFor(hover) : -1; }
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

  const snaps = props.snapshots ?? []; const ghost = ghostIdx != null ? snaps[ghostIdx] : null;
  const u = props.units;
  const mass = (kg: number | null) => (kg == null ? "—" : u === "imperial" ? `${kgToLb(kg).toFixed(1)} lb` : `${kg.toFixed(1)} kg`);
  return (
    <>
    <div className="mbody">
      <canvas ref={canvasRef} aria-label="Live 3D body" />
      <div ref={labRef} className="mlabels" />
      <div className="hud top"><span>{hasData ? "Overlay" : "Tour"}</span><div className="seg" style={{ pointerEvents: "auto" }} role="group" aria-label="Overlay">{(["change", "grecian", "symmetry"] as HeatMode[]).map((m) => <button key={m} type="button" className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{m}</button>)}</div></div>
      {hasData && !ghost && <div className="leg"><i /><span>{mode === "change" ? "circumference up · down vs previous" : mode === "grecian" ? "at target · below target" : "even · one side behind"}</span></div>}
      <div className="hud bot"><span>Region <b ref={regionLabelRef}>hover a muscle</b></span><span>{props.shape.fem > 0.5 ? "female base" : "male base"} · {Object.keys(props.shape.girthsM).length} of 9 girths fitted</span></div>
    </div>
    {snaps.length > 0 && (
        <div className="scrub">
          <div className="scrub-h">
            <label htmlFor="ghost-toggle" className="scrub-l"><input id="ghost-toggle" type="checkbox" checked={ghostIdx != null} onChange={(e) => setGhostIdx(e.target.checked ? Math.max(0, snaps.length - 2) : null)} /> Ghost</label>
            <span className="scrub-v">{ghost ? `${ghost.label}${ghost.isFull ? " · full scan" : ""} · ${mass(ghost.weightKg)}${ghost.bodyFatPct != null ? ` · ${ghost.bodyFatPct.toFixed(1)}%` : ""}` : `${snaps.length} measurement${snaps.length === 1 ? "" : "s"} on the timeline`}</span>
          </div>
          <input className="scrub-r" type="range" min={0} max={Math.max(0, snaps.length - 1)} step={1} value={ghostIdx ?? snaps.length - 1} disabled={ghostIdx == null} onChange={(e) => setGhostIdx(Number(e.target.value))} aria-label="Scan timeline" />
          <div className="scrub-t"><span>{snaps[0]?.label}</span><span>{snaps[snaps.length - 1]?.label}</span></div>
        </div>
      )}
    </>
  );
}
