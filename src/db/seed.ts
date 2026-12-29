import type { EventKind, Girth, MeasurementPayload } from "@/engine/types";
import { appendEvents, upsertProfile } from "./repo";

/**
 * Example data: a 34-year-old male on a moderate cut for 90 days. Weigh-ins most days,
 * four full scans about a month apart, a handful of check-ins with vitals.
 */
export async function seedExample(profileId: number, userId: number | null = null, now = new Date()): Promise<{ events: number }> {
  const DAY = 86_400_000;
  await upsertProfile(profileId, {
    name: "James", sex: "male", birthDate: "1992-05-14", heightCm: 180.3, wristCm: 17.0, ankleCm: 22.6,
    activity: "moderate", trainingAgeYears: 3, phase: "cut", units: "imperial", scanCadenceDays: 28, targetBodyFatPct: 15,
  }, userId);
  const rows: Array<{ kind: EventKind; occurredAt: Date; payload: unknown }> = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  // weight: 193 lb -> ~186 lb over 90 days with noise, skipping some days
  const startKg = 87.5, endKg = 84.4;
  for (let d = 90; d >= 0; d--) {
    if (rnd() < 0.22) continue;
    const frac = (90 - d) / 90;
    const kg = startKg + (endKg - startKg) * frac + (rnd() - 0.5) * 0.9;
    rows.push({ kind: "weigh_in", occurredAt: new Date(now.getTime() - d * DAY - 2 * 3600_000), payload: { weightKg: +kg.toFixed(2), source: "manual" } });
  }
  const scan = (k: number): MeasurementPayload => {
    const g: Partial<Record<Girth, number>> = {
      neck: 39.6 - k * 0.08, shoulders: 124.0 + k * 0.4, chest: 104.6 + k * 0.5, waist: 86.6 - k * 0.9, hips: 100.8 - k * 0.3,
      upperArmL: 38.1 + k * 0.17, upperArmR: 38.6 + k * 0.17, forearmL: 30.4 + k * 0.08, forearmR: 30.6 + k * 0.08,
      thighL: 60.4 + k * 0.1, thighR: 60.6 + k * 0.1, calfL: 38.5 + k * 0.06, calfR: 38.8 + k * 0.06,
    };
    for (const key of Object.keys(g) as Girth[]) g[key] = +((g[key] as number) + (rnd() - 0.5) * 0.2).toFixed(1);
    return { girthsCm: g, biaBodyFatPct: +(21.2 - k * 0.9 + (rnd() - 0.5) * 0.6).toFixed(1), skinfoldsMm: { chest: 9 - k * 0.5, abdomen: 22 - k * 1.4, thigh: 13 - k * 0.6 } };
  };
  [90, 61, 33, 5].forEach((d, i) => rows.push({ kind: "measurement", occurredAt: new Date(now.getTime() - d * DAY - 3 * 3600_000), payload: scan(i) }));
  // a partial waist-and-arms measurement between scans
  rows.push({ kind: "measurement", occurredAt: new Date(now.getTime() - 19 * DAY - 3 * 3600_000), payload: { girthsCm: { waist: 84.9, upperArmL: 38.5, upperArmR: 39.0 } } });
  const trainings = ["solid", "hard", "rest", "solid", "light", "pb", "solid"] as const;
  for (let d = 84; d >= 1; d -= 3) {
    rows.push({ kind: "check_in", occurredAt: new Date(now.getTime() - d * DAY - 1 * 3600_000), payload: {
      feel: (3 + Math.floor(rnd() * 3)) as 3 | 4 | 5, training: trainings[d % trainings.length], nutrition: rnd() < 0.75 ? "on" : "mostly",
      sleepHours: +(6.6 + rnd() * 1.6).toFixed(1), restingHr: 55 + Math.floor(rnd() * 4), systolic: 116 + Math.floor(rnd() * 6), diastolic: 74 + Math.floor(rnd() * 5),
      spo2: 97 + Math.floor(rnd() * 2), hrvMs: 62 + Math.floor(rnd() * 18), steps: 7800 + Math.floor(rnd() * 4200), calories: 2250 + Math.floor(rnd() * 300), proteinG: 160 + Math.floor(rnd() * 40),
    } });
  }
  rows.push({ kind: "test", occurredAt: new Date(now.getTime() - 70 * DAY), payload: { pushups: 38, plankSec: 125, squat1rmKg: 130, bench1rmKg: 95, deadlift1rmKg: 160, gripKg: 52 } });
  rows.push({ kind: "test", occurredAt: new Date(now.getTime() - 8 * DAY), payload: { pushups: 44, plankSec: 150, squat1rmKg: 137.5, bench1rmKg: 100, deadlift1rmKg: 170, gripKg: 54, jumpCm: 52, mileSec: 468 } });
  const n = await appendEvents(profileId, rows);
  return { events: n };
}
