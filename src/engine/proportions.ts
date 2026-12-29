import type { Girth } from "./types";

/** McCallum's "Grecian ideal" ratios, driven by the wrist circumference. All values in cm. */
export function grecianTargets(wristCm: number): Record<"chest" | "waist" | "hips" | "neck" | "upperArm" | "forearm" | "thigh" | "calf", number> {
  const chest = wristCm * 6.5;
  return {
    chest,
    waist: chest * 0.70,
    hips: chest * 0.85,
    neck: chest * 0.37,
    upperArm: chest * 0.36,
    forearm: chest * 0.29,
    thigh: chest * 0.53,
    calf: chest * 0.34,
  };
}

export const GOLDEN = 1.618;

export const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

/** Score a measurement against a target where bigger is better (muscle): 100 at or above target. */
export const scoreToward = (actual: number, target: number) => clamp(100 * Math.min(1, actual / target));
/** Score where smaller is better (waist): 100 at or below target. */
export const scoreUnder = (actual: number, target: number) => clamp(100 * Math.min(1, target / actual));

export const symmetryScore = (l: number, r: number) => clamp(100 * (1 - Math.abs(l - r) / ((l + r) / 2)));

export const avg = (a: number | undefined, b: number | undefined): number | null =>
  a != null && b != null ? (a + b) / 2 : a ?? b ?? null;

export const PAIRS: Array<{ key: string; label: string; l: Girth; r: Girth; target: keyof ReturnType<typeof grecianTargets> }> = [
  { key: "upperArm", label: "Arms", l: "upperArmL", r: "upperArmR", target: "upperArm" },
  { key: "forearm", label: "Forearms", l: "forearmL", r: "forearmR", target: "forearm" },
  { key: "thigh", label: "Thighs", l: "thighL", r: "thighR", target: "thigh" },
  { key: "calf", label: "Calves", l: "calfL", r: "calfR", target: "calf" },
];
