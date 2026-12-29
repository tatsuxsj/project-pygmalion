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

/**
 * Sex, muscle and fat morphs plus height, then a built-in athletic frame: wider shoulders and chest,
 * a slight waist pinch and a deeper ribcage. Arms translate outward with the torso edge rather than
 * stretching, so limb cross-sections stay round. Sets: 0 male, 1 female, 2 male muscle, 3 female muscle,
 * 4 male fat, 5 female fat, 6 male lean, 7 female lean.
 */
export function shape(data: BodyData, out: Float32Array, p: BodyShapeParams, frame = true) {
  const b = data.base, S = data.sets, a = 1 - p.fem, f = p.fem;
  const hasFat = S.length >= 8;
  const fatPos = Math.max(0, p.fat), fatNeg = Math.max(0, -p.fat);
  for (let i = 0; i < out.length; i++) {
    let v = b[i] + a * (S[0][i] + p.muscle * S[2][i]) + f * (S[1][i] + p.muscle * S[3][i]);
    if (hasFat) v += a * (fatPos * S[4][i] + fatNeg * S[6][i]) + f * (fatPos * S[5][i] + fatNeg * S[7][i]);
    out[i] = v;
  }
  const hs = p.heightScale, m = 1 - 0.45 * f;
  for (let v = 0; v < out.length; v += 3) {
    const x = out[v], y = out[v + 1], z = out[v + 2];
    const upper = sstep(0.22, 0.48, y) * (1 - sstep(0.58, 0.68, y));
    const waist = sstep(0.12, 0.26, y) * (1 - sstep(0.28, 0.40, y));
    const chestZ = sstep(0.30, 0.44, y) * (1 - sstep(0.52, 0.60, y));
    const sx = frame ? 1.04 + 0.12 * upper * m - 0.025 * waist * m : 1;
    const ax = Math.abs(x), edge = 0.21;
    // scale inside the torso width, translate beyond it (arms ride outward, keep their thickness)
    const base = frame ? 1.04 : 1;
    const nx = ax <= edge ? ax * sx : ax * base + (sx - base) * edge;
    out[v] = (x < 0 ? -nx : nx) * hs;
    out[v + 1] = (y + 0.9) * hs - 0.9;
    out[v + 2] = z * (frame ? 1.04 + 0.06 * chestZ * m - 0.02 * waist * m : 1) * hs;
  }
}

/** Tape-measure circumference of a slice: the convex-hull perimeter of the part's vertices near that height, in model metres. */
export type RingSpec = { y: number; part: "torso" | "arm" | "leg" | "all"; narrow?: number };
export function meshGirth(pos: Float32Array, n: number, ring: RingSpec, regionOf?: Uint8Array, edges?: Uint16Array): number {
  return hullPerimeter(slicePoints(pos, n, ring, regionOf, edges));
}

const isArmRegion = (r: number) => r === 7 || r === 8 || r === 9 || r === 10;
const isLegRegion = (r: number) => r >= 15 && r <= 20;
function partOfRegion(r: number): "torso" | "arm" | "leg" { return isArmRegion(r) ? "arm" : isLegRegion(r) ? "leg" : "torso"; }

function passes(i: number, x: number, ring: RingSpec, regionOf?: Uint8Array): boolean {
  const ax = Math.abs(x);
  if (ring.narrow != null && ax > ring.narrow) return false;
  if (ring.part === "all") return true;
  if (regionOf) {
    const r = regionOf[i];
    if (partOfRegion(r) !== ring.part && !(ring.part === "arm" && r === 3 && ring.y < 0.40)) return false;
    if (ring.part === "torso" && r === 3) return false; // deltoid cap sits outside the chest tape
    if (ring.part !== "torso" && x < 0.005) return false; // one limb only
    return true;
  }
  if (ring.part === "torso") return ax <= 0.22;
  if (ring.part === "arm") return x >= 0.23;
  return x >= 0.01 && ax <= 0.3;
}

/**
 * The cross-section of a part at one height. With the edge list this is the exact plane cut
 * (every mesh edge crossing the plane contributes its intersection), otherwise the vertices in a
 * thin band around the plane.
 */
function slicePoints(pos: Float32Array, n: number, ring: RingSpec, regionOf?: Uint8Array, edges?: Uint16Array): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  if (edges) {
    const Y = ring.y;
    for (let e = 0; e < edges.length; e += 2) {
      const a = edges[e], b = edges[e + 1]; const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1];
      if ((ya - Y) * (yb - Y) > 0 || ya === yb) continue;
      const xa = pos[a * 3], xb = pos[b * 3];
      if (!passes(a, xa, ring, regionOf) || !passes(b, xb, ring, regionOf)) continue;
      const t = (Y - ya) / (yb - ya);
      pts.push([xa + (xb - xa) * t, pos[a * 3 + 2] + (pos[b * 3 + 2] - pos[a * 3 + 2]) * t]);
    }
    if (pts.length >= 6) return pts;
    pts.length = 0;
  }
  let th = 0.012;
  while (pts.length < 10 && th < 0.06) {
    pts.length = 0;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1]; if (Math.abs(y - ring.y) > th) continue;
      if (passes(i, x, ring, regionOf)) pts.push([x, pos[i * 3 + 2]]);
    }
    th *= 1.5;
  }
  return pts;
}

/** Perimeter of the convex hull of 2-D points (monotone chain), which is what a tape wrapped around a slice measures. */
export function hullPerimeter(pts: Array<[number, number]>): number {
  if (pts.length < 3) return 0;
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = []; for (const q of P) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper: Array<[number, number]> = []; for (let i = P.length - 1; i >= 0; i--) { const q = P[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let per = 0; for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; per += Math.hypot(a[0] - b[0], a[1] - b[1]); }
  return per;
}

/**
 * Where each tape goes, in rest-pose model metres at 1.80 m. Chest sits under the armpit, thigh just
 * below the glute fold, calf at the belly of the muscle. Arm tapes are read with the arm hanging (tapeY).
 */
const FIT_RINGS: Array<{ k: RingKey; tapeY?: number } & RingSpec> = [
  { k: "neck", y: 0.64, part: "torso", narrow: 0.08 }, { k: "shoulders", y: 0.50, part: "all" }, { k: "chest", y: 0.40, part: "torso" }, { k: "waist", y: 0.24, part: "torso" }, { k: "hips", y: 0.02, part: "torso" },
  { k: "upperArm", y: 0.34, tapeY: 0.37, part: "arm" }, { k: "forearm", y: 0.10, tapeY: 0.15, part: "arm" }, { k: "thigh", y: -0.14, part: "leg" }, { k: "calf", y: -0.48, part: "leg" },
];

const ARM_DOWN = -0.38, SH_X = 0.19, SH_Y = 0.50;
/** Arm-swing weight in rest-pose coordinates (same field the viewer animates with). */
export function armWeight(x: number, y: number, hs: number): number {
  const ax = Math.abs(x) / hs, yy = y / hs;
  return sstep(0.16, 0.26, ax) * (1 - sstep(0.56, 0.62, yy)) * (yy > 0.1 ? 1 : sstep(0.30, 0.42, ax));
}
/** Rotate one rest-pose point into the arms-down tape pose. */
export function armDownPoint(x: number, y: number, hs: number, w = armWeight(x, y, hs)): [number, number] {
  if (w <= 0) return [x, y];
  const sd = x < 0 ? -1 : 1, a = ARM_DOWN * w * sd, c = Math.cos(a), s = Math.sin(a);
  const px = x - sd * SH_X * hs, py = y - SH_Y * hs;
  return [px * c - py * s + sd * SH_X * hs, px * s + py * c + SH_Y * hs];
}
/** The mesh with arms hanging at the sides: the pose a tape measure is read in. */
export function tapePose(pos: Float32Array, n: number, hs: number): Float32Array {
  const out = new Float32Array(pos);
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1]; const w = armWeight(x, y, hs); if (w <= 0) continue; const [nx, ny] = armDownPoint(x, y, hs, w); out[i * 3] = nx; out[i * 3 + 1] = ny; }
  return out;
}

/** Mesh circumferences at every tape ring, read on the arms-down pose, in model metres. */
export function meshGirths(pos: Float32Array, n: number, hs: number, seg: Segmentation): Record<RingKey, number> {
  const tape = tapePose(pos, n, hs);
  const out = {} as Record<RingKey, number>;
  for (const r of FIT_RINGS) {
    out[r.k] = meshGirth(tape, n, { y: (r.tapeY ?? r.y) * hs, part: r.part, narrow: r.narrow != null ? r.narrow * hs : undefined }, seg.regionOf, seg.edges);
  }
  return out;
}

function measureFactors(pos: Float32Array, n: number, p: BodyShapeParams, seg: Segmentation): Record<RingKey, number> {
  const mesh = meshGirths(pos, n, p.heightScale, seg);
  const factors = {} as Record<RingKey, number>;
  for (const r of FIT_RINGS) {
    const target = p.girthsM[r.k];
    factors[r.k] = target != null && mesh[r.k] > 0.05 ? Math.min(1.16, Math.max(0.88, target / mesh[r.k])) : 1;
  }
  return factors;
}

/**
 * Nudge each body part so its circumference at the tape rings matches the measured girths.
 * The scale is a smooth (C1) field along each part, parts blend across the soft region masks so
 * nothing steps at the armpit or groin, and factors are capped so the tape adjusts the athletic
 * frame rather than inflating or collapsing it.
 */
export function fitGirths(pos: Float32Array, n: number, p: BodyShapeParams, seg: Segmentation): Record<RingKey, number> {
  const hs = p.heightScale;
  const R = seg.regionOf;
  const factors = measureFactors(pos, n, p, seg);
  if (Object.values(factors).every((f) => f === 1)) return factors;
  // unmeasured rings inherit their neighbour so the field has no spurious bumps
  const or = (a: number, b: number) => (a !== 1 ? a : b);
  const F = { ...factors };
  F.shoulders = or(factors.shoulders, factors.chest); F.neck = or(factors.neck, F.shoulders);
  F.hips = or(factors.hips, or(factors.waist, factors.thigh)); F.waist = or(factors.waist, (F.hips + or(factors.chest, 1)) / 2);
  F.forearm = or(factors.forearm, factors.upperArm); F.calf = or(factors.calf, factors.thigh);
  const torsoKnots: Array<[number, number]> = [[-0.14 * hs, F.hips], [0.02 * hs, F.hips], [0.24 * hs, F.waist], [0.40 * hs, F.chest], [0.50 * hs, F.shoulders], [0.64 * hs, F.neck], [0.72 * hs, 1]];
  const armKnots: Array<[number, number]> = [[-0.14 * hs, 1], [-0.02 * hs, F.forearm], [0.16 * hs, F.forearm], [0.30 * hs, F.upperArm], [0.42 * hs, F.upperArm], [0.54 * hs, F.shoulders]];
  const legKnots: Array<[number, number]> = [[-0.90 * hs, 1], [-0.76 * hs, F.calf], [-0.44 * hs, F.calf], [-0.30 * hs, F.thigh], [-0.08 * hs, F.thigh], [0.04 * hs, F.hips]];
  // smoothstep between knots: flat at each ring, no kinks between them
  const sm = (x: number, k: Array<[number, number]>) => { if (x <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) { if (x <= k[i][0]) { const [x0, y0] = k[i - 1], [x1, y1] = k[i]; return y0 + sstep(x0, x1, x) * (y1 - y0); } } return k[k.length - 1][1]; };
  // per-band centres of each part from the current shape
  const B = 45; const acc = (filter: (i: number, ax: number) => boolean) => { const sx = new Float64Array(B), sz = new Float64Array(B), c = new Uint32Array(B); for (let i = 0; i < n; i++) { const ax = Math.abs(pos[i * 3]), y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (!filter(i, ax)) continue; const b = Math.min(B - 1, Math.max(0, Math.floor((y + 0.9) / 1.8 * B))); sx[b] += ax; sz[b] += z; c[b]++; } return (y: number) => { const b = Math.min(B - 1, Math.max(0, Math.floor((y + 0.9) / 1.8 * B))); for (let d = 0; d < B; d++) { const lo = b - d, hi = b + d; if (lo >= 0 && c[lo]) return [sx[lo] / c[lo], sz[lo] / c[lo]]; if (hi < B && c[hi]) return [sx[hi] / c[hi], sz[hi] / c[hi]]; } return [0, 0]; }; };
  const armC = acc((i) => isArmRegion(R[i])), legC = acc((i, ax) => isLegRegion(R[i]) && ax > 0.01), torsoC = acc((i) => !isArmRegion(R[i]) && !isLegRegion(R[i]));
  const M = seg.masks;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3; const x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2]; const sd = x < 0 ? -1 : 1;
    let wA = 0, wL = 0, wT = 0;
    for (let r = 0; r < M.length; r++) { const w = M[r][i]; if (!w) continue; if (isArmRegion(r)) wA += w; else if (isLegRegion(r)) wL += w; else wT += w; }
    const ws = wA + wL + wT || 1; wA /= ws; wL /= ws; wT /= ws;
    const fA = wA ? sm(y, armKnots) : 1, fL = wL ? sm(y, legKnots) : 1, fT = wT ? sm(y, torsoKnots) : 1;
    const f = wA * fA + wL * fL + wT * fT;
    if (Math.abs(f - 1) < 1e-4) continue;
    const ca = wA ? armC(y) : [0, 0], cl = wL ? legC(y) : [0, 0], ct = wT ? torsoC(y) : [0, 0];
    const cx = sd * (wA * ca[0] + wL * cl[0]); const cz = wA * ca[1] + wL * cl[1] + wT * ct[1];
    pos[i3] = cx + (x - cx) * f; pos[i3 + 2] = cz + (z - cz) * f;
  }
  return factors;
}

export interface Segmentation { regionOf: Uint8Array; masks: Float32Array[]; edges: Uint16Array }

/** Classify each vertex against the local axis of its limb or torso slice, then diffuse masks along edges for soft borders. */
export function segment(data: BodyData): Segmentation {
  const N = data.n;
  const male = new Float32Array(N * 3); shape(data, male, { fem: 0, muscle: 0.6, fat: 0, heightScale: 1, girthsM: {} });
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
    // deltoid cap vs upper arm: split along the arm axis (22 degrees out from the shoulder joint), 9 cm down from the joint
    else if (x > 0.17 && y < 0.62 && y >= -0.02 && (y < 0.40 ? x > 0.23 : (x - 0.19) * 0.375 + (0.50 - y) * 0.927 >= 0.09)) { const c = armC(y); r = z > c.cz ? 7 : 8; }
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
  return { regionOf, masks, edges: data.edges };
}

export interface RingFit { cx: number; cz: number; rx: number; rz: number; y: number }
export function ringFit(pos: Float32Array, n: number, ring: RingSpec, regionOf?: Uint8Array, edges?: Uint16Array): RingFit {
  const pts = slicePoints(pos, n, ring, regionOf, edges);
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (const p of pts) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
  return { cx: (minx + maxx) / 2, cz: (minz + maxz) / 2, rx: (maxx - minx) / 2 + 0.012, rz: (maxz - minz) / 2 + 0.012, y: ring.y };
}
