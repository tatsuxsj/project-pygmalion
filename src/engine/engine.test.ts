import { describe, expect, it } from "vitest";
import { caseyButtMaxLeanLb, ensembleBodyFat, ffmi, jacksonPollock3, jacksonPollock7, katchMcArdleBmr, mifflinBmr, navyBodyFat, SEE } from "./composition";
import { ewmaTrend, slopePerWeek } from "./trend";
import { grecianTargets, symmetryScore } from "./proportions";
import { abilityMod, bodyFatScore, pw, toAbility } from "./attributes";
import { buildSheet } from "./sheet";
import type { BodyEvent, Profile } from "./types";

describe("composition estimators", () => {
  it("US Navy male matches the worked example (70 in, neck 15 in, waist 34 in)", () => {
    const v = navyBodyFat("male", 177.8, 38.1, 86.36)!;
    expect(v).toBeCloseTo(17.4, 0);
  });
  it("US Navy female needs hips and lands in a plausible range", () => {
    expect(navyBodyFat("female", 165, 32, 72, null)).toBeNull();
    const v = navyBodyFat("female", 165, 32, 72, 96)!;
    expect(v).toBeGreaterThan(18); expect(v).toBeLessThan(30);
  });
  it("Jackson-Pollock 3-site male: sum 45 mm at age 30 is about 13.6%", () => {
    const v = jacksonPollock3("male", 30, { chest: 15, abdomen: 18, thigh: 12 })!;
    expect(v).toBeCloseTo(13.6, 0);
  });
  it("Jackson-Pollock 7-site returns null when a site is missing", () => {
    expect(jacksonPollock7("male", 30, { chest: 10, abdomen: 15 })).toBeNull();
  });
  it("ensemble is inverse-variance weighted with a tighter error than any member", () => {
    const e = ensembleBodyFat([{ method: "navy", value: 18.9, see: SEE.navy }, { method: "jp3", value: 17.6, see: SEE.jp3 }, { method: "bia", value: 18.7, see: SEE.bia }])!;
    expect(e.value).toBeGreaterThan(17.6); expect(e.value).toBeLessThan(18.9);
    expect(e.se).toBeLessThan(SEE.jp7);
    expect(e.spread).toBeCloseTo(1.3, 5);
  });
  it("FFMI normalises to 1.80 m", () => {
    expect(ffmi(68.9, 180)).toBeCloseTo(21.3, 1);
    expect(ffmi(68.9, 170)).toBeGreaterThan(ffmi(68.9, 180));
  });
  it("Casey Butt ceiling for 71 in, 6.6 in wrist, 8.8 in ankle at 10% lands near 180 lb lean", () => {
    const v = caseyButtMaxLeanLb(71, 6.6, 8.8, 10);
    expect(v).toBeGreaterThan(172); expect(v).toBeLessThan(188);
  });
  it("BMR equations agree on an average male within 10%", () => {
    const km = katchMcArdleBmr(68.9), mf = mifflinBmr("male", 84.4, 180, 34);
    expect(Math.abs(km - mf) / mf).toBeLessThan(0.1);
  });
});

describe("trend", () => {
  const DAY = 86_400_000;
  it("ignores a single noisy reading but follows a sustained change", () => {
    const pts = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ t: d * DAY, v: 86 }));
    pts.push({ t: 7 * DAY, v: 88.5 }); // salty dinner
    const tr = ewmaTrend(pts);
    expect(tr[tr.length - 1].trend).toBeLessThan(86.4);
    const sustained = [...Array(30)].map((_, d) => ({ t: d * DAY, v: 86 - d * 0.1 }));
    const tr2 = ewmaTrend(sustained);
    expect(slopePerWeek(tr2, 28)!).toBeLessThan(-0.4);
  });
  it("handles irregular sampling: a two-week gap counts more than a second reading the same morning", () => {
    const a = ewmaTrend([{ t: 0, v: 86 }, { t: 14 * DAY, v: 84 }]);
    const b = ewmaTrend([{ t: 0, v: 86 }, { t: 1_800_000, v: 84 }]);
    expect(a[1].trend).toBeLessThan(b[1].trend);
  });
});

describe("proportions and scoring", () => {
  it("Grecian targets scale from the wrist", () => {
    const t = grecianTargets(17.0);
    expect(t.chest).toBeCloseTo(110.5, 1);
    expect(t.waist / t.chest).toBeCloseTo(0.7, 5);
  });
  it("symmetry is 100 for equal limbs and drops with difference", () => {
    expect(symmetryScore(38, 38)).toBe(100);
    expect(symmetryScore(38, 37.5)).toBeCloseTo(98.68, 1);
  });
  it("piecewise interpolation and ability mapping", () => {
    expect(pw(5, [[0, 0], [10, 100]])).toBe(50);
    expect(toAbility(100)).toBe(20); expect(toAbility(0)).toBe(3);
    expect(abilityMod(14)).toBe(2); expect(abilityMod(9)).toBe(-1);
    expect(bodyFatScore("male", 12)).toBeGreaterThan(bodyFatScore("male", 24));
  });
});

describe("sheet", () => {
  const profile: Profile = { id: 1, name: "Test", sex: "male", birthDate: "1992-05-01", heightCm: 180, wristCm: 17, ankleCm: 22.5, activity: "moderate", trainingAgeYears: 3, phase: "cut", units: "imperial", scanCadenceDays: 28, targetBodyFatPct: 15 };
  const at = (daysAgo: number) => new Date(Date.UTC(2026, 11, 28) - daysAgo * 86_400_000).toISOString();
  const events: BodyEvent[] = [];
  let id = 1;
  for (let d = 60; d >= 0; d -= 2) events.push({ id: id++, kind: "weigh_in", occurredAt: at(d), createdAt: at(d), payload: { weightKg: 88 - (60 - d) * 0.05 } });
  const full = (scale: number) => ({ neck: 39.5, shoulders: 125 + scale, chest: 105 + scale, waist: 85 - scale, hips: 100, upperArmL: 38, upperArmR: 38.6 + scale * 0.2, forearmL: 30.5, forearmR: 30.7, thighL: 60.5, thighR: 60.7, calfL: 38.6, calfR: 38.9 });
  events.push({ id: id++, kind: "measurement", occurredAt: at(35), createdAt: at(35), payload: { girthsCm: full(0) } });
  events.push({ id: id++, kind: "measurement", occurredAt: at(5), createdAt: at(5), payload: { girthsCm: full(1), biaBodyFatPct: 18.7 } });
  events.push({ id: id++, kind: "check_in", occurredAt: at(3), createdAt: at(3), payload: { restingHr: 56, systolic: 118, diastolic: 76, sleepHours: 7.2, feel: 4 } });
  const sheet = buildSheet(profile, events, new Date(Date.UTC(2026, 11, 28)));

  it("derives body fat from two methods and a weight trend", () => {
    expect(sheet.bodyFat).not.toBeNull();
    expect(sheet.bodyFat!.estimates.map((e) => e.method).sort()).toEqual(["bia", "navy"]);
    expect(sheet.weight!.slopeKgPerWeek!).toBeLessThan(0);
    expect(sheet.composition!.ffmi).toBeGreaterThan(18);
  });
  it("counts two full scans and dates the next one", () => {
    expect(sheet.counts.scans).toBe(2);
    expect(sheet.nextScanDueDays).toBe(23);
  });
  it("produces eight ability scores in range and a conditions list", () => {
    expect(sheet.attributes).toHaveLength(8);
    for (const a of sheet.attributes) { expect(a.score).toBeGreaterThanOrEqual(3); expect(a.score).toBeLessThanOrEqual(20); }
    expect(sheet.conditions.some((c) => c.key === "deficit")).toBe(true);
    expect(sheet.conditions.some((c) => c.key === "waist")).toBe(true);
  });
  it("flags the arm asymmetry and fills region cards", () => {
    expect(sheet.regions.upperArm.symmetry!).toBeLessThan(99);
    expect(sheet.regions.waist.deltaCm).toBeCloseTo(-1, 5);
    expect(sheet.regions.chest.targetCm).toBeCloseTo(110.5, 1);
  });
  it("is empty-safe with no events", () => {
    const s = buildSheet(profile, [], new Date());
    expect(s.weight).toBeNull(); expect(s.bodyFat).toBeNull(); expect(s.attributes).toHaveLength(8);
  });
});

describe("body shape", () => {
  it("maps FFMI and body fat into morph blends and girth targets", async () => {
    const { bodyShapeParams, ellipsePerimeter, fatBlend, muscleBlend } = await import("./bodyshape");
    expect(muscleBlend("male", 18)).toBeCloseTo(0.55, 5); expect(muscleBlend("male", 21)).toBeCloseTo(0.55 + 0.45 * 3 / 7, 5); expect(muscleBlend("male", 25)).toBe(1);
    expect(muscleBlend("female", 15)).toBeCloseTo(0.45, 5); expect(muscleBlend("female", 18)).toBeCloseTo(0.45 + 0.55 * 3 / 7, 5);
    expect(fatBlend("male", 15)).toBe(0); expect(fatBlend("male", 33)).toBe(1); expect(fatBlend("male", 5)).toBeLessThan(0);
    const p = bodyShapeParams({ sex: "male", heightCm: 180 }, { chest: 104, upperArmL: 38, upperArmR: 39 }, 21, 15);
    expect(p.girthsM.chest).toBeCloseTo(1.04, 5); expect(p.girthsM.upperArm).toBeCloseTo(0.385, 5); expect(p.girthsM.waist).toBeUndefined();
    expect(ellipsePerimeter(1, 1)).toBeCloseTo(2 * Math.PI, 3);
  });
});
