export type Sex = "male" | "female";
export type Phase = "cut" | "maintain" | "bulk" | "recomp";
export type Activity = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type Units = "imperial" | "metric";

export interface Profile {
  id: number;
  name: string;
  sex: Sex;
  birthDate: string; // ISO date
  heightCm: number;
  wristCm: number | null;
  ankleCm: number | null;
  activity: Activity;
  trainingAgeYears: number;
  phase: Phase;
  units: Units;
  scanCadenceDays: number;
  targetBodyFatPct: number | null;
}

export const GIRTHS = [
  "neck", "shoulders", "chest", "waist", "hips",
  "upperArmL", "upperArmR", "forearmL", "forearmR",
  "thighL", "thighR", "calfL", "calfR",
] as const;
export type Girth = (typeof GIRTHS)[number];

export const SKINFOLDS = ["chest", "abdomen", "thigh", "triceps", "subscapular", "suprailiac", "midaxillary"] as const;
export type Skinfold = (typeof SKINFOLDS)[number];

export interface WeighInPayload { weightKg: number; source?: string }
export interface MeasurementPayload {
  girthsCm: Partial<Record<Girth, number>>;
  skinfoldsMm?: Partial<Record<Skinfold, number>>;
  biaBodyFatPct?: number | null;
  note?: string;
}
export type Training = "rest" | "light" | "solid" | "hard" | "pb";
export type Nutrition = "on" | "mostly" | "off";
export interface CheckInPayload {
  feel?: 1 | 2 | 3 | 4 | 5;
  training?: Training;
  nutrition?: Nutrition;
  sleepHours?: number;
  restingHr?: number;
  systolic?: number;
  diastolic?: number;
  spo2?: number;
  hrvMs?: number;
  calories?: number;
  proteinG?: number;
  steps?: number;
  session?: string;
  note?: string;
  source?: string;
}

/** Occasional capability tests. Loads in kg, times in seconds, jump in cm. */
export interface TestPayload {
  pushups?: number;
  plankSec?: number;
  squat1rmKg?: number;
  bench1rmKg?: number;
  deadlift1rmKg?: number;
  gripKg?: number;
  jumpCm?: number;
  mileSec?: number;
  note?: string;
}
export const TEST_FIELDS = ["pushups", "plankSec", "squat1rmKg", "bench1rmKg", "deadlift1rmKg", "gripKg", "jumpCm", "mileSec"] as const;
export type TestField = (typeof TEST_FIELDS)[number];

export type EventKind = "weigh_in" | "measurement" | "check_in" | "test";
export type PayloadOf<K extends EventKind> =
  K extends "weigh_in" ? WeighInPayload :
  K extends "measurement" ? MeasurementPayload :
  K extends "check_in" ? CheckInPayload :
  TestPayload;

export interface BodyEvent<K extends EventKind = EventKind> {
  id: number;
  kind: K;
  occurredAt: string; // ISO datetime
  createdAt: string;
  payload: PayloadOf<K>;
}

export interface Estimate { method: "navy" | "jp3" | "jp7" | "bia"; value: number; see: number }
export interface Ensemble { value: number; se: number; spread: number; estimates: Estimate[] }

export interface ScoredValue {
  key: string;
  label: string;
  value: number | null;      // raw, in display-agnostic engine units (cm, kg, %, ratio)
  display: string;           // formatted for the profile's units
  score: number | null;      // 0..100 against the reference
  note?: string;
}

export interface AttributeStat {
  key: "STR" | "DEX" | "CON" | "END" | "VIT" | "CHA" | "WIS" | "INT";
  name: string;
  score: number;     // 3..20
  modifier: number;  // floor((score-10)/2)
  source: string;
}

export interface Condition { key: string; label: string; detail: string; tone: "accent" | "cool" | "warn" | "dim" }
