import { MUSCLES } from "./regions";
import { ellipsePerimeter, type BodyShapeParams, type RingKey } from "@/engine/bodyshape";

export interface BodyData { n: number; base: Float32Array; tris: Uint16Array; edges: Uint16Array; sets: Float32Array[] }

export function parseBody(buf: ArrayBuffer): BodyData {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== "PYGB") throw new Error("bad body file");
  const n = dv.getUint32(4, true), nTri = dv.getUint32(8, true), nEdge = dv.getUint32(12, true), nSets = dv.getUint32(16, true), qs = dv.getFloat32(20, true);
  let off = 24;
  const base = new Float32Array(buf, off, n * 3); off += n * 12;
  const tris = new Uint16Array(buf, off, nTri * 3); off += nTri * 6;
  const edges = new Uint16Array(buf, off, nEdge * 2); off += nEdge * 4;
  const sets: Float32Array[] = [];
  for (let s = 0; s < nSets; s++) { const q = new Int16Array(buf, off, n * 3); off += n * 6; const f = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) f[i] = q[i] * qs; sets.push(f); }
  return { n, base, tris, edges, sets };
}

export const sstep = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** Sex, muscle and fat morphs plus height. Sets: 0 male, 1 female, 2 male muscle, 3 female muscle, 4 male fat, 5 female fat, 6 male lean, 7 female lean. */
export function shape(data: BodyData, out: Float32Array, p: BodyShapeParams, heroic = false) {
  const b = data.base, S = data.sets, a = 1 - p.fem, f = p.fem;
  const hasFat = S.length >= 8;
  const fatPos = Math.max(0, p.fat), fatNeg = Math.max(0, -p.fat);
  for (let i = 0; i < out.length; i++) {
    let v = b[i] + a * (S[0][i] + p.muscle * S[2][i]) + f * (S[1][i] + p.muscle * S[3][i]);
    if (hasFat) v += a * (fatPos * S[4][i] + fatNeg * S[6][i]) + f * (fatPos * S[5][i] + fatNeg * S[7][i]);
    out[i] = v;
  }
  const hs = p.heightScale;
  for (let v = 0; v < out.length; v += 3) {
    const y = out[v + 1];
    const sx = heroic ? 1.05 + 0.08 * sstep(0.12, 0.52, y) * (1 - f * 0.5) : 1;
    out[v] *= sx * hs; out[v + 1] = (y + 0.9) * hs - 0.9; out[v + 2] *= (heroic ? 1.05 : 1) * hs;
  }
}

/** Mesh circumference at a ring, in model metres. */
export function meshGirth(pos: Float32Array, n: number, ring: { y: number; part: "torso" | "arm" | "leg" }): number {
  const f = ringFit(pos, n, ring);
  return ellipsePerimeter(f.rx - 0.012, f.rz - 0.012);
}

const FIT_RINGS: Array<{ k: RingKey; y: number; part: "torso" | "arm" | "leg" }> = [
  { k: "neck", y: 0.62, part: "torso" }, { k: "shoulders", y: 0.50, part: "torso" }, { k: "chest", y: 0.43, part: "torso" }, { k: "waist", y: 0.24, part: "torso" }, { k: "hips", y: 0.02, part: "torso" },
  { k: "upperArm", y: 0.34, part: "arm" }, { k: "forearm", y: 0.10, part: "arm" }, { k: "thigh", y: -0.20, part: "leg" }, { k: "calf", y: -0.56, part: "leg" },
];

/** Radially scale each body part so its circumference at the tape rings matches the measured girths. */
export function fitGirths(pos: Float32Array, n: number, p: BodyShapeParams, seg: Segmentation): Record<RingKey, number> {
  const factors = {} as Record<RingKey, number>;
  for (const r of FIT_RINGS) {
    const target = p.girthsM[r.k];
    if (target == null) { factors[r.k] = 1; continue; }
    const ring = { y: r.y * p.heightScale, part: r.part };
    const mesh = meshGirth(pos, n, ring);
    factors[r.k] = mesh > 0.05 ? Math.min(1.35, Math.max(0.82, target / mesh)) : 1;
  }
  const hs = p.heightScale;
  // piecewise-linear factor along y per part, fading to 1 past the ends
  const torsoKnots: Array<[number, number]> = [[-0.14 * hs, factors.thigh], [0.02 * hs, factors.hips], [0.24 * hs, factors.waist], [0.43 * hs, factors.chest], [0.50 * hs, factors.shoulders], [0.62 * hs, factors.neck], [0.70 * hs, 1]];
  const armKnots: Array<[number, number]> = [[-0.14 * hs, 1], [-0.02 * hs, factors.forearm], [0.16 * hs, factors.forearm], [0.30 * hs, factors.upperArm], [0.50 * hs, factors.upperArm]];
  const legKnots: Array<[number, number]> = [[-0.9 * hs, 1], [-0.80 * hs, factors.calf], [-0.50 * hs, factors.calf], [-0.36 * hs, factors.thigh], [0.02 * hs, factors.thigh]];
  const pw = (x: number, k: Array<[number, number]>) => { if (x <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) { if (x <= k[i][0]) { const [x0, y0] = k[i - 1], [x1, y1] = k[i]; return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); } } return k[k.length - 1][1]; };
  // axes per part from band centroids of the current shape
  const B = 45; const acc = (filter: (ax: number, y: number, z: number) => boolean) => { const sx = new Float64Array(B), sz = new Float64Array(B), c = new Uint32Array(B); for (let i = 0; i < n; i++) { const ax = Math.abs(pos[i * 3]), y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (!filter(ax, y, z)) continue; const b = Math.min(B - 1, Math.max(0, Math.floor((y + 0.9) / 1.8 * B))); sx[b] += ax; sz[b] += z; c[b]++; } return (y: number) => { const b = Math.min(B - 1, Math.max(0, Math.floor((y + 0.9) / 1.8 * B))); for (let d = 0; d < B; d++) { const lo = b - d, hi = b + d; if (lo >= 0 && c[lo]) return [sx[lo] / c[lo], sz[lo] / c[lo]]; if (hi < B && c[hi]) return [sx[hi] / c[hi], sz[hi] / c[hi]]; } return [0, 0]; }; };
  const R = seg.regionOf;
  const isArm = (r: number) => r === 7 || r === 8 || r === 9 || r === 10;
  const isLeg = (r: number) => r >= 15 && r <= 20;
  const armC = acc((ax, y) => isArmAt(ax, y)), legC = acc((ax, y) => y < 0.08 * hs && y > -0.82 * hs && ax < 0.30 * hs && ax > 0.02), torsoC = acc((ax, y) => ax < 0.23 * hs && y > -0.14 * hs && y < 0.7 * hs);
  function isArmAt(ax: number, y: number) { return ax > 0.23 * hs && y < 0.46 * hs && y > -0.02 * hs; }
  for (let i = 0; i < n; i++) {
    const i3 = i * 3; const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2]; const r = R[i]; const sd = x < 0 ? -1 : 1;
    let f: number, cx: number, cz: number;
    if (isArm(r)) { f = pw(y, armKnots); const c = armC(y); cx = sd * c[0]; cz = c[1]; }
    else if (isLeg(r)) { f = pw(y, legKnots); const c = legC(y); cx = sd * c[0]; cz = c[1]; }
    else { f = pw(y, torsoKnots); const c = torsoC(y); cx = 0; cz = c[1]; }
    if (f === 1) continue;
    pos[i3] = cx + (x - cx) * f; pos[i3 + 2] = cz + (z - cz) * f;
  }
  return factors;
}

export interface Segmentation { regionOf: Uint8Array; masks: Float32Array[] }

/** Classify each vertex against the local axis of its limb or torso slice, then diffuse masks along edges for soft borders. */
export function segment(data: BodyData): Segmentation {
  const N = data.n;
  const male = new Float32Array(N * 3); shape(data, male, { fem: 0, muscle: 0.6, fat: 0, heightScale: 1, girthsM: {} }, true);
  function bandStats(filter: (ax: number, y: number, z: number) => boolean) {
    const B = 45, sx = new Float64Array(B), sz = new Float64Array(B), c = new Uint32Array(B);
    for (let i = 0; i < N; i++) { const ax = Math.abs(male[i * 3]), y = male[i * 3 + 1], z = male[i * 3 + 2]; if (!filter(ax, y, z)) continue; const b = Math.min(B - 1, Math.max(0, Math.floor((y + 0.9) / 1.8 * B))); sx[b] += ax; sz[b] += z; c[b]++; }
    return (y: number) => { const b = Math.min(B - 1, Math.max(0, Math.floor((y + 0.9) / 1.8 * B))); for (let d = 0; d < B; d++) { const lo = b - d, hi = b + d; if (lo >= 0 && c[lo]) return { cx: sx[lo] / c[lo], cz: sz[lo] / c[lo] }; if (hi < B && c[hi]) return { cx: sx[hi] / c[hi], cz: sz[hi] / c[hi] }; } return { cx: 0, cz: 0 }; };
  }
  const armC = bandStats((ax, y) => ax > 0.23 && y < 0.46 && y > -0.02);
  const legC = bandStats((ax, y) => y < 0.08 && y > -0.82 && ax < 0.30 && ax > 0.02);
  const torsoC = bandStats((ax, y) => ax < 0.23 && y > -0.12 && y < 0.66);
  const regionOf = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const x = Math.abs(male[i * 3]), y = male[i * 3 + 1], z = male[i * 3 + 2]; let r: number;
    if (y < -0.82) r = 20;
    else if (y < -0.44) { const c = legC(y); r = z < c.cz ? 18 : 19; }
    else if (y < -0.12) { const c = legC(y); const dx = x - c.cx, dz = z - c.cz, rr = Math.hypot(dx, dz) + 1e-6; r = dz > 0.3 * rr ? 15 : dz < -0.3 * rr ? 16 : dx < 0 ? 17 : dz >= 0 ? 15 : 16; }
    else if (x > 0.45 && y < -0.02) r = 10;
    else if (x > 0.23 && y < 0.21) r = 9;
    else if (x > 0.23 && y < 0.42) { const c = armC(y); r = z > c.cz ? 7 : 8; }
    else if (x > 0.17 && y >= 0.40 && y < 0.62) r = 3;
    else if (y >= 0.66) r = 0;
    else {
      const c = torsoC(y); const front = z > c.cz;
      if (y >= 0.58) r = x < 0.08 || front ? 1 : 2;
      else if (y >= 0.54 && !front && x < 0.2) r = 2;
      else if (y >= 0.44) r = front ? 4 : x < 0.2 ? 2 : 5;
      else if (y >= 0.38) r = front ? 4 : 5;
      else if (y >= 0.22) r = front ? (x < 0.085 ? 11 : 12) : 5;
      else if (y >= 0.08) r = front ? (x < 0.085 ? 11 : 12) : 6;
      else r = front ? 14 : 13;
    }
    regionOf[i] = r;
  }
  // adjacency
  const deg = new Uint16Array(N); for (let i = 0; i < data.edges.length; i++) deg[data.edges[i]]++;
  const adjStart = new Uint32Array(N + 1); for (let i = 0; i < N; i++) adjStart[i + 1] = adjStart[i] + deg[i];
  const adj = new Uint16Array(adjStart[N]); const fill = new Uint32Array(N);
  for (let i = 0; i < data.edges.length; i += 2) { const a = data.edges[i], b = data.edges[i + 1]; adj[adjStart[a] + fill[a]++] = b; adj[adjStart[b] + fill[b]++] = a; }
  function blur(src: Float32Array, iter: number) {
    let cur: Float32Array = src; let nxt: Float32Array = new Float32Array(N);
    for (let k = 0; k < iter; k++) {
      for (let v = 0; v < N; v++) { let s = 0; const c = adjStart[v + 1] - adjStart[v]; for (let e = adjStart[v]; e < adjStart[v + 1]; e++) s += cur[adj[e]]; nxt[v] = c ? 0.45 * cur[v] + 0.55 * s / c : cur[v]; }
      const t = cur; cur = nxt; nxt = t === src ? new Float32Array(N) : t;
    }
    return cur;
  }
  const masks: Float32Array[] = [];
  for (let r = 0; r < MUSCLES.length; r++) { const m0 = new Float32Array(N); for (let i = 0; i < N; i++) m0[i] = regionOf[i] === r ? 1 : 0; masks.push(blur(m0, 3)); }
  return { regionOf, masks };
}

export interface RingFit { cx: number; cz: number; rx: number; rz: number; y: number }
export function ringFit(pos: Float32Array, n: number, ring: { y: number; part: "torso" | "arm" | "leg" }): RingFit {
  let pts: Array<[number, number]> = []; let th = 0.012;
  while (pts.length < 10 && th < 0.05) {
    pts = [];
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (Math.abs(y - ring.y) > th) continue; const ax = Math.abs(x);
      if (ring.part === "torso" && ax > 0.22) continue; if (ring.part === "arm" && x < 0.23) continue; if (ring.part === "leg" && (x < 0.01 || ax > 0.3)) continue;
      pts.push([x, z]);
    }
    th *= 1.5;
  }
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (const p of pts) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
  return { cx: (minx + maxx) / 2, cz: (minz + maxz) / 2, rx: (maxx - minx) / 2 + 0.012, rz: (maxz - minz) / 2 + 0.012, y: ring.y };
}
