import type { Activity, Ensemble, Estimate, Sex, Skinfold } from "./types";
import { cmToIn, kgToLb } from "./units";

const log10 = Math.log10;

/** Published standard errors of estimate, in body-fat percentage points. */
export const SEE = { navy: 3.5, jp3: 3.6, jp7: 3.4, bia: 4.0 } as const;

/** US Navy circumference method (Hodgdon & Beckett 1984), inputs in cm. */
export function navyBodyFat(sex: Sex, heightCm: number, neckCm: number, waistCm: number, hipsCm?: number | null): number | null {
  if (!(heightCm > 0 && neckCm > 0 && waistCm > 0)) return null;
  if (sex === "male") {
    const d = waistCm - neckCm;
    if (d <= 0) return null;
    return 495 / (1.0324 - 0.19077 * log10(d) + 0.15456 * log10(heightCm)) - 450;
  }
  if (!(hipsCm && hipsCm > 0)) return null;
  const d = waistCm + hipsCm - neckCm;
  if (d <= 0) return null;
  return 495 / (1.29579 - 0.35004 * log10(d) + 0.221 * log10(heightCm)) - 450;
}

/** Siri equation: body density to body-fat percentage. */
export const siri = (density: number) => 495 / density - 450;

const JP3_SITES: Record<Sex, Skinfold[]> = {
  male: ["chest", "abdomen", "thigh"],
  female: ["triceps", "suprailiac", "thigh"],
};
const JP7_SITES: Skinfold[] = ["chest", "midaxillary", "triceps", "subscapular", "abdomen", "suprailiac", "thigh"];

function sumSites(folds: Partial<Record<Skinfold, number>>, sites: Skinfold[]): number | null {
  let s = 0;
  for (const k of sites) { const v = folds[k]; if (!(v && v > 0)) return null; s += v; }
  return s;
}

/** Jackson-Pollock 3-site, skinfolds in mm. */
export function jacksonPollock3(sex: Sex, ageYears: number, folds: Partial<Record<Skinfold, number>>): number | null {
  const s = sumSites(folds, JP3_SITES[sex]);
  if (s == null) return null;
  const d = sex === "male"
    ? 1.10938 - 0.0008267 * s + 0.0000016 * s * s - 0.0002574 * ageYears
    : 1.0994921 - 0.0009929 * s + 0.0000023 * s * s - 0.0001392 * ageYears;
  return siri(d);
}

/** Jackson-Pollock 7-site, skinfolds in mm. */
export function jacksonPollock7(sex: Sex, ageYears: number, folds: Partial<Record<Skinfold, number>>): number | null {
  const s = sumSites(folds, JP7_SITES);
  if (s == null) return null;
  const d = sex === "male"
    ? 1.112 - 0.00043499 * s + 0.00000055 * s * s - 0.00028826 * ageYears
    : 1.097 - 0.00046971 * s + 0.00000056 * s * s - 0.00012828 * ageYears;
  return siri(d);
}

/** Inverse-variance weighted ensemble of the available estimates. */
export function ensembleBodyFat(estimates: Estimate[]): Ensemble | null {
  const es = estimates.filter((e) => Number.isFinite(e.value) && e.value > 1 && e.value < 70);
  if (!es.length) return null;
  let num = 0, den = 0;
  for (const e of es) { const w = 1 / (e.see * e.see); num += w * e.value; den += w; }
  const value = num / den;
  const se = Math.sqrt(1 / den);
  const vals = es.map((e) => e.value);
  const spread = Math.max(...vals) - Math.min(...vals);
  return { value, se, spread, estimates: es };
}

export const leanMassKg = (weightKg: number, bodyFatPct: number) => weightKg * (1 - bodyFatPct / 100);
export const fatMassKg = (weightKg: number, bodyFatPct: number) => weightKg * (bodyFatPct / 100);

/** Fat-free mass index, normalised to 1.80 m (Kouri et al. 1995). */
export function ffmi(leanKg: number, heightCm: number): number {
  const h = heightCm / 100;
  return leanKg / (h * h) + 6.1 * (1.8 - h);
}

/** Casey Butt's maximum lean body mass model (lb), inputs in inches, body fat as a percentage. */
export function caseyButtMaxLeanLb(heightIn: number, wristIn: number, ankleIn: number, bodyFatPct: number): number {
  return Math.pow(heightIn, 1.5) * (Math.sqrt(wristIn) / 22.667 + Math.sqrt(ankleIn) / 17.0104) * (bodyFatPct / 224 + 1);
}
export function caseyButtMaxLeanKg(heightCm: number, wristCm: number, ankleCm: number, bodyFatPct: number): number {
  return caseyButtMaxLeanLb(cmToIn(heightCm), cmToIn(wristCm), cmToIn(ankleCm), bodyFatPct) * 0.45359237;
}

export const katchMcArdleBmr = (leanKg: number) => 370 + 21.6 * leanKg;
export function mifflinBmr(sex: Sex, weightKg: number, heightCm: number, ageYears: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + (sex === "male" ? 5 : -161);
}
export const ACTIVITY_FACTOR: Record<Activity, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
export const tdee = (bmr: number, activity: Activity) => bmr * ACTIVITY_FACTOR[activity];

/** Age at which the Mifflin reference BMR equals the measured (Katch-McArdle) BMR. */
export function metabolicAge(sex: Sex, weightKg: number, heightCm: number, bmr: number): number {
  const base = 10 * weightKg + 6.25 * heightCm + (sex === "male" ? 5 : -161);
  const age = (base - bmr) / 5;
  return Math.min(80, Math.max(18, age));
}

export const whtr = (waistCm: number, heightCm: number) => waistCm / heightCm;
export const whr = (waistCm: number, hipsCm: number) => waistCm / hipsCm;
export const bmi = (weightKg: number, heightCm: number) => weightKg / Math.pow(heightCm / 100, 2);

export function ageYears(birthDate: string, at: Date = new Date()): number {
  const b = new Date(birthDate);
  let a = at.getUTCFullYear() - b.getUTCFullYear();
  const m = at.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < b.getUTCDate())) a--;
  return Math.max(0, a);
}

export { kgToLb };
