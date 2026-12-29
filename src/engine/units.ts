import type { Units } from "./types";

export const CM_PER_IN = 2.54;
export const KG_PER_LB = 0.45359237;

export const cmToIn = (cm: number) => cm / CM_PER_IN;
export const inToCm = (inch: number) => inch * CM_PER_IN;
export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const lbToKg = (lb: number) => lb * KG_PER_LB;

export function fmtLength(cm: number | null | undefined, units: Units, digits = 1): string {
  if (cm == null || !Number.isFinite(cm)) return "—";
  return units === "imperial" ? `${cmToIn(cm).toFixed(digits)} in` : `${cm.toFixed(digits)} cm`;
}
export function fmtMass(kg: number | null | undefined, units: Units, digits = 1): string {
  if (kg == null || !Number.isFinite(kg)) return "—";
  return units === "imperial" ? `${kgToLb(kg).toFixed(digits)} lb` : `${kg.toFixed(digits)} kg`;
}
export function fmtDeltaLength(cm: number | null | undefined, units: Units): string {
  if (cm == null || !Number.isFinite(cm)) return "—";
  const v = Math.round((units === "imperial" ? cmToIn(cm) : cm) * 10) / 10;
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(1)} ${units === "imperial" ? "in" : "cm"}`;
}
export function fmtDeltaMass(kg: number | null | undefined, units: Units): string {
  if (kg == null || !Number.isFinite(kg)) return "—";
  const v = Math.round((units === "imperial" ? kgToLb(kg) : kg) * 10) / 10;
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(1)} ${units === "imperial" ? "lb" : "kg"}`;
}
export function lengthUnit(units: Units) { return units === "imperial" ? "in" : "cm"; }
export function massUnit(units: Units) { return units === "imperial" ? "lb" : "kg"; }
/** Parse a user-entered length in the profile's units into cm. */
export function parseLengthToCm(v: string | number | null | undefined, units: Units): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (!Number.isFinite(n)) return null;
  return units === "imperial" ? inToCm(n) : n;
}
export function parseMassToKg(v: string | number | null | undefined, units: Units): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (!Number.isFinite(n)) return null;
  return units === "imperial" ? lbToKg(n) : n;
}
