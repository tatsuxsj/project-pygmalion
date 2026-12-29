import type { Girth, Profile, Sex } from "./types";

/** Tape regions the parametric body is fitted to. */
export type RingKey = "neck" | "shoulders" | "chest" | "waist" | "hips" | "upperArm" | "forearm" | "thigh" | "calf";
export const RING_KEYS: RingKey[] = ["neck", "shoulders", "chest", "waist", "hips", "upperArm", "forearm", "thigh", "calf"];
const RING_GIRTHS: Record<RingKey, Girth[]> = {
  neck: ["neck"], shoulders: ["shoulders"], chest: ["chest"], waist: ["waist"], hips: ["hips"],
  upperArm: ["upperArmL", "upperArmR"], forearm: ["forearmL", "forearmR"], thigh: ["thighL", "thighR"], calf: ["calfL", "calfR"],
};

export interface BodyShapeParams {
  /** 0 male .. 1 female */
  fem: number;
  /** 0 average .. 1 maximum muscle target */
  muscle: number;
  /** -1 minimum weight target .. 0 average .. +1 maximum weight target */
  fat: number;
  /** model is 1.80 m tall at 1.0 */
  heightScale: number;
  /** target circumference per ring in metres, only where measured */
  girthsM: Partial<Record<RingKey, number>>;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Muscle morph weight. The frame always reads as trained (floor 0.55 male, 0.45 female);
 * FFMI moves it from there towards the maximum target.
 */
export function muscleBlend(sex: Sex, ffmi: number | null): number {
  const floor = sex === "male" ? 0.55 : 0.45;
  if (ffmi == null) return floor + 0.15;
  const t = sex === "male" ? clamp((ffmi - 18) / 7, 0, 1) : clamp((ffmi - 15) / 7, 0, 1);
  return floor + (1 - floor) * t;
}
export function fatBlend(sex: Sex, bodyFatPct: number | null): number {
  if (bodyFatPct == null) return 0;
  return sex === "male" ? clamp((bodyFatPct - 15) / 18, -1, 1) : clamp((bodyFatPct - 24) / 16, -1, 1);
}

export function bodyShapeParams(profile: Pick<Profile, "sex" | "heightCm">, girthsCm: Partial<Record<Girth, number>>, ffmi: number | null, bodyFatPct: number | null): BodyShapeParams {
  const girthsM: Partial<Record<RingKey, number>> = {};
  for (const k of RING_KEYS) {
    const vs = RING_GIRTHS[k].map((g) => girthsCm[g]).filter((v): v is number => typeof v === "number" && v > 0);
    if (vs.length) girthsM[k] = vs.reduce((a, b) => a + b, 0) / vs.length / 100;
  }
  return { fem: profile.sex === "female" ? 1 : 0, muscle: muscleBlend(profile.sex, ffmi), fat: fatBlend(profile.sex, bodyFatPct), heightScale: clamp(profile.heightCm / 180, 0.8, 1.2), girthsM };
}

/** Ramanujan's approximation for the perimeter of an ellipse. */
export function ellipsePerimeter(a: number, b: number): number {
  const h = Math.pow(a - b, 2) / Math.pow(a + b, 2);
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}
