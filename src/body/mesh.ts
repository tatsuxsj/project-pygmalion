import { MUSCLES } from "./regions";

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

const MUS_M = 1.0, MUS_F = 0.7;
export const sstep = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** Male/female blend with an athletic muscle level and a heroic width scale through the shoulders. */
export function shape(data: BodyData, out: Float32Array, fem: number) {
  const b = data.base, m = data.sets[0], f = data.sets[1], mm = data.sets[2], fm = data.sets[3]; const a = 1 - fem;
  for (let i = 0; i < out.length; i++) out[i] = b[i] + a * (m[i] + MUS_M * mm[i]) + fem * (f[i] + MUS_F * fm[i]);
  for (let v = 0; v < out.length; v += 3) { const y = out[v + 1]; const sx = 1.05 + 0.08 * sstep(0.12, 0.52, y) * (1 - fem * 0.5); out[v] *= sx; out[v + 2] *= 1.05; }
}

export interface Segmentation { regionOf: Uint8Array; masks: Float32Array[] }

/** Classify each vertex against the local axis of its limb or torso slice, then diffuse masks along edges for soft borders. */
export function segment(data: BodyData): Segmentation {
  const N = data.n;
  const male = new Float32Array(N * 3); shape(data, male, 0);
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
