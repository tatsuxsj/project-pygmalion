import type { AttributeStat, Sex } from "./types";
import { clamp } from "./proportions";

/** Piecewise-linear interpolation through sorted [x, y] knots, clamped at the ends. */
export function pw(x: number, knots: Array<[number, number]>): number {
  if (x <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const [x0, y0] = knots[i - 1], [x1, y1] = knots[i];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return knots[knots.length - 1][1];
}

/** Body-fat score against ACE categories, higher is leaner within the healthy range. */
export function bodyFatScore(sex: Sex, bf: number): number {
  const shift = sex === "female" ? 8 : 0;
  return clamp(pw(bf - shift, [[4, 70], [8, 90], [10, 95], [13, 88], [17, 75], [20, 62], [24, 45], [30, 25], [35, 10], [45, 2]]));
}
export function ffmiScore(sex: Sex, v: number): number {
  const shift = sex === "female" ? -3 : 0;
  return clamp(pw(v - shift, [[15, 15], [17, 30], [19, 50], [21, 70], [23, 85], [25, 95], [27, 99]]));
}
export const whtrScore = (v: number) => clamp(pw(v, [[0.40, 97], [0.43, 95], [0.46, 88], [0.50, 75], [0.55, 50], [0.60, 30], [0.70, 10]]));
export const restingHrScore = (v: number) => clamp(pw(v, [[40, 97], [45, 95], [50, 90], [55, 85], [60, 75], [65, 65], [70, 55], [75, 45], [85, 25], [100, 5]]));
export const sleepScore = (h: number) => clamp(pw(h, [[4, 15], [5, 30], [6, 50], [7, 75], [7.5, 90], [8.5, 92], [9.5, 75], [11, 50]]));
export function bpScore(sys: number, dia: number): number {
  if (sys < 120 && dia < 80) return 90;
  if (sys < 130 && dia < 85) return 75;
  if (sys < 140 && dia < 90) return 55;
  if (sys < 160 && dia < 100) return 35;
  return 15;
}
export const taperScore = (shoulderToWaist: number) => clamp(pw(shoulderToWaist, [[1.1, 20], [1.3, 50], [1.45, 70], [1.618, 92], [1.75, 100]]));
export const metabolicAgeScore = (metAge: number, age: number) => clamp(pw(metAge - age, [[-15, 98], [-8, 90], [-3, 78], [0, 65], [5, 45], [12, 25], [20, 8]]));

/** Map a 0..100 percentage score to a 3..20 ability score. */
export const toAbility = (pct: number) => Math.round(3 + (clamp(pct) / 100) * 17);
export const abilityMod = (score: number) => Math.floor((score - 10) / 2);

export function makeStat(key: AttributeStat["key"], name: string, pct: number, source: string): AttributeStat {
  const score = toAbility(pct);
  return { key, name, score, modifier: abilityMod(score), source };
}

/** Weighted mean of the provided (value, weight) pairs, skipping nulls and renormalising. */
export function wmean(parts: Array<[number | null | undefined, number]>, fallback = 50): number {
  let num = 0, den = 0;
  for (const [v, w] of parts) if (v != null && Number.isFinite(v)) { num += v * w; den += w; }
  return den > 0 ? num / den : fallback;
}

export const hrvScore = (ms: number) => clamp(pw(ms, [[15, 20], [25, 35], [40, 55], [60, 75], [80, 90], [110, 97]]));
export const spo2Score = (v: number) => clamp(pw(v, [[90, 10], [94, 40], [96, 70], [97, 85], [98, 92], [100, 97]]));
export const stepsScore = (v: number) => clamp(pw(v, [[2000, 15], [5000, 35], [8000, 60], [10000, 75], [13000, 90], [16000, 97]]));
/** Relative strength: three-lift total divided by bodyweight. */
export function relStrengthScore(sex: Sex, ratio: number): number {
  const r = sex === "female" ? ratio / 0.72 : ratio;
  return clamp(pw(r, [[1.5, 10], [2.5, 25], [3.0, 35], [4.0, 55], [5.0, 80], [6.0, 95], [7.0, 99]]));
}
export const pushupScore = (sex: Sex, n: number) => clamp(pw(sex === "female" ? n / 0.6 : n, [[5, 10], [15, 30], [25, 50], [40, 70], [55, 85], [70, 95]]));
export const plankScore = (sec: number) => clamp(pw(sec, [[20, 10], [45, 30], [75, 50], [120, 70], [180, 88], [240, 96]]));
export const gripScore = (sex: Sex, kg: number) => clamp(pw(sex === "female" ? kg + 14 : kg, [[25, 10], [35, 30], [45, 55], [55, 75], [65, 90], [75, 97]]));
export const jumpScore = (sex: Sex, cm: number) => clamp(pw(sex === "female" ? cm + 10 : cm, [[25, 10], [35, 30], [45, 50], [55, 70], [65, 88], [75, 96]]));
export const mileScore = (sex: Sex, sec: number) => clamp(pw(sex === "female" ? sec - 60 : sec, [[330, 98], [360, 95], [420, 82], [480, 66], [540, 52], [600, 40], [720, 22], [900, 8]]));
