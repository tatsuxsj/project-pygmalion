import type { AttributeStat, BodyEvent, CheckInPayload, Condition, Ensemble, Estimate, Girth, MeasurementPayload, Profile, ScoredValue, TestPayload, WeighInPayload } from "./types";
import { GIRTHS } from "./types";
import { ageYears, caseyButtMaxLeanKg, ensembleBodyFat, fatMassKg, ffmi, jacksonPollock3, jacksonPollock7, katchMcArdleBmr, leanMassKg, metabolicAge, navyBodyFat, SEE, tdee, whr, whtr } from "./composition";
import { ewmaTrend, slopePerWeek, trendAt, type TrendPoint } from "./trend";
import { avg, clamp, GOLDEN, grecianTargets, PAIRS, scoreToward, scoreUnder, symmetryScore } from "./proportions";
import { bodyFatScore, bpScore, ffmiScore, gripScore, hrvScore, jumpScore, makeStat, metabolicAgeScore, mileScore, plankScore, pushupScore, relStrengthScore, restingHrScore, sleepScore, spo2Score, stepsScore, taperScore, whtrScore, wmean } from "./attributes";
import { fmtDeltaLength, fmtDeltaMass, fmtLength, fmtMass, kgToLb } from "./units";
import { bodyShapeParams, type BodyShapeParams } from "./bodyshape";

const DAY = 86_400_000;

export type RegionKey = "neck" | "shoulders" | "chest" | "waist" | "hips" | "upperArm" | "forearm" | "thigh" | "calf";
export interface RegionInfo {
  key: RegionKey; label: string;
  currentCm: number | null; previousCm: number | null; deltaCm: number | null;
  leftCm: number | null; rightCm: number | null; symmetry: number | null;
  targetCm: number | null; progress: number | null;
  seriesCm: number[]; lastMeasuredAt: string | null;
  display: { current: string; delta: string; target: string };
  how: string;
}

export interface GirthReading { valueCm: number; at: string }

export interface Snapshot {
  at: string; isFull: boolean; label: string;
  girthsCm: Partial<Record<Girth, number>>;
  weightKg: number | null; bodyFatPct: number | null; leanKg: number | null; ffmi: number | null;
  params: BodyShapeParams;
}

export interface Sheet {
  profile: Profile; now: string; age: number;
  shape: BodyShapeParams;
  snapshots: Snapshot[];
  counts: { events: number; weighIns: number; measurements: number; checkIns: number; tests: number; scans: number };
  weight: { latestKg: number; trendKg: number; series: TrendPoint[]; change30dKg: number | null; slopeKgPerWeek: number | null; lastAt: string } | null;
  bodyFat: Ensemble | null;
  composition: { leanKg: number; fatKg: number; ffmi: number; ceilingLeanKg: number | null; ceilingUsedPct: number | null; potentialLeftKg: number | null; bmi: number } | null;
  metabolism: { bmr: number; tdee: number; energyBalanceKcal: number | null; fatRateKgPerWeek: number | null; metabolicAge: number; intakeKcal: number | null; adaptiveTdee: number | null; proteinG: number | null } | null;
  groups: { physique: ScoredValue[]; proportion: ScoredValue[]; symmetry: ScoredValue[]; metabolism: ScoredValue[]; capability: ScoredValue[]; dataQuality: ScoredValue[] };
  attributes: AttributeStat[];
  conditions: Condition[];
  regions: Record<RegionKey, RegionInfo>;
  latestGirths: Partial<Record<Girth, GirthReading>>;
  vitals: { restingHr: number | null; systolic: number | null; diastolic: number | null; sleepHours: number | null; spo2: number | null; hrvMs: number | null; steps: number | null; at: string | null };
  scans: string[]; lastScanAt: string | null; nextScanDueDays: number | null;
  dataQuality: { confidence: number; completeness: number; methods: string[]; consistencyCm: number | null; daysSinceMeasure: number | null };
  milestone: { targetBodyFatPct: number; etaDays: number | null; etaDate: string | null } | null;
}

const REGION_DEFS: Array<{ key: RegionKey; label: string; girths: Girth[]; target: keyof ReturnType<typeof grecianTargets> | "shoulders"; how: string }> = [
  { key: "neck", label: "Neck", girths: ["neck"], target: "neck", how: "Below the larynx, tape level, relaxed. Feeds the US Navy body-fat estimate." },
  { key: "shoulders", label: "Shoulders", girths: ["shoulders"], target: "shoulders", how: "Around the widest point of the deltoids, arms relaxed. Drives the shoulder-to-waist ratio." },
  { key: "chest", label: "Chest", girths: ["chest"], target: "chest", how: "At the nipple line, relaxed, after a normal exhale. Grecian ideal is 6.5× wrist." },
  { key: "waist", label: "Waist", girths: ["waist"], target: "waist", how: "At the navel, relaxed, not sucked in. Feeds body fat, waist-to-height and the taper." },
  { key: "hips", label: "Hips", girths: ["hips"], target: "hips", how: "At the widest point of the glutes. Feeds the female Navy estimate and waist-to-hip." },
  { key: "upperArm", label: "Upper arms", girths: ["upperArmL", "upperArmR"], target: "upperArm", how: "Flexed, at the peak of the biceps. Grecian ideal is 2.5× wrist, the same as the calf." },
  { key: "forearm", label: "Forearms", girths: ["forearmL", "forearmR"], target: "forearm", how: "One inch below the elbow, relaxed, fist loosely closed." },
  { key: "thigh", label: "Thighs", girths: ["thighL", "thighR"], target: "thigh", how: "Mid-thigh, standing with weight even. Grecian ideal is 1.75× knee." },
  { key: "calf", label: "Calves", girths: ["calfL", "calfR"], target: "calf", how: "At the widest point, standing. Grecian ideal matches the upper arm." },
];

function isFullScan(p: MeasurementPayload): boolean {
  return GIRTHS.every((g) => typeof p.girthsCm[g] === "number" && (p.girthsCm[g] as number) > 0);
}

function sv(key: string, label: string, value: number | null, display: string, score: number | null, note?: string): ScoredValue {
  return { key, label, value, display, score: score == null ? null : Math.round(score), note };
}

export function buildSheet(profile: Profile, events: BodyEvent[], nowDate: Date = new Date()): Sheet {
  const now = nowDate.getTime();
  const units = profile.units;
  const age = ageYears(profile.birthDate, nowDate);
  const sorted = [...events].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  const weighIns = sorted.filter((e): e is BodyEvent<"weigh_in"> => e.kind === "weigh_in");
  const measurements = sorted.filter((e): e is BodyEvent<"measurement"> => e.kind === "measurement");
  const checkIns = sorted.filter((e): e is BodyEvent<"check_in"> => e.kind === "check_in");
  const tests = sorted.filter((e): e is BodyEvent<"test"> => e.kind === "test");

  // ---- weight trend ----
  const series = ewmaTrend(weighIns.map((e) => ({ t: Date.parse(e.occurredAt), v: (e.payload as WeighInPayload).weightKg })));
  let weight: Sheet["weight"] = null;
  if (series.length) {
    const last = series[series.length - 1];
    const t30 = trendAt(series, last.t - 30 * DAY);
    const earliest = series[0];
    const change30 = last.t - earliest.t >= 7 * DAY && t30 != null ? last.trend - t30 : null;
    weight = { latestKg: last.v, trendKg: last.trend, series, change30dKg: change30, slopeKgPerWeek: slopePerWeek(series, 28), lastAt: new Date(last.t).toISOString() };
  }

  // ---- latest girth per key, history per key ----
  const latestGirths: Partial<Record<Girth, GirthReading>> = {};
  const history: Partial<Record<Girth, GirthReading[]>> = {};
  for (const m of measurements) {
    const p = m.payload as MeasurementPayload;
    for (const g of GIRTHS) {
      const v = p.girthsCm[g];
      if (typeof v === "number" && v > 0) {
        latestGirths[g] = { valueCm: v, at: m.occurredAt };
        (history[g] ??= []).push({ valueCm: v, at: m.occurredAt });
      }
    }
  }
  const lastMeasurement = measurements[measurements.length - 1] ?? null;
  const daysSinceMeasure = lastMeasurement ? (now - Date.parse(lastMeasurement.occurredAt)) / DAY : null;

  // ---- body fat ensemble ----
  const estimates: Estimate[] = [];
  const g = (k: Girth) => latestGirths[k]?.valueCm ?? null;
  const navy = navyBodyFat(profile.sex, profile.heightCm, g("neck") ?? 0, g("waist") ?? 0, g("hips"));
  if (navy != null) estimates.push({ method: "navy", value: navy, see: SEE.navy });
  const lastFolds = [...measurements].reverse().find((m) => (m.payload as MeasurementPayload).skinfoldsMm && Object.keys((m.payload as MeasurementPayload).skinfoldsMm!).length);
  if (lastFolds && now - Date.parse(lastFolds.occurredAt) < 90 * DAY) {
    const folds = (lastFolds.payload as MeasurementPayload).skinfoldsMm!;
    const jp7 = jacksonPollock7(profile.sex, age, folds);
    const jp3 = jacksonPollock3(profile.sex, age, folds);
    if (jp7 != null) estimates.push({ method: "jp7", value: jp7, see: SEE.jp7 });
    else if (jp3 != null) estimates.push({ method: "jp3", value: jp3, see: SEE.jp3 });
  }
  const lastBia = [...measurements].reverse().find((m) => typeof (m.payload as MeasurementPayload).biaBodyFatPct === "number");
  if (lastBia && now - Date.parse(lastBia.occurredAt) < 45 * DAY) estimates.push({ method: "bia", value: (lastBia.payload as MeasurementPayload).biaBodyFatPct as number, see: SEE.bia });
  const bodyFat = ensembleBodyFat(estimates);

  // ---- composition and metabolism ----
  let composition: Sheet["composition"] = null;
  let metabolism: Sheet["metabolism"] = null;
  if (weight && bodyFat) {
    const leanKg = leanMassKg(weight.trendKg, bodyFat.value);
    const fatKg = fatMassKg(weight.trendKg, bodyFat.value);
    const f = ffmi(leanKg, profile.heightCm);
    let ceilingLeanKg: number | null = null;
    if (profile.wristCm && profile.ankleCm) ceilingLeanKg = caseyButtMaxLeanKg(profile.heightCm, profile.wristCm, profile.ankleCm, Math.max(5, Math.min(bodyFat.value, 15)));
    composition = {
      leanKg, fatKg, ffmi: f, ceilingLeanKg,
      ceilingUsedPct: ceilingLeanKg ? clamp((leanKg / ceilingLeanKg) * 100) : null,
      potentialLeftKg: ceilingLeanKg ? Math.max(0, ceilingLeanKg - leanKg) : null,
      bmi: weight.trendKg / Math.pow(profile.heightCm / 100, 2),
    };
    const bmr = katchMcArdleBmr(leanKg);
    const t = tdee(bmr, profile.activity);
    const slope = weight.slopeKgPerWeek;
    const energyBalanceKcal = slope != null ? (slope * 7700) / 7 : null;
    const recentCi = checkIns.filter((c) => now - Date.parse(c.occurredAt) < 14 * DAY).map((c) => c.payload as CheckInPayload);
    const cals = recentCi.map((c) => c.calories).filter((v): v is number => v != null && v > 0);
    const prot = recentCi.map((c) => c.proteinG).filter((v): v is number => v != null && v > 0);
    const intakeKcal = cals.length >= 3 ? cals.reduce((a, b) => a + b, 0) / cals.length : null;
    const adaptiveTdee = intakeKcal != null && energyBalanceKcal != null ? intakeKcal - energyBalanceKcal : null;
    metabolism = { bmr, tdee: t, energyBalanceKcal, fatRateKgPerWeek: slope, metabolicAge: metabolicAge(profile.sex, weight.trendKg, profile.heightCm, bmr), intakeKcal, adaptiveTdee, proteinG: prot.length ? prot.reduce((a, b) => a + b, 0) / prot.length : null };
  }

  // ---- regions ----
  const targets = profile.wristCm ? grecianTargets(profile.wristCm) : null;
  const regions = {} as Record<RegionKey, RegionInfo>;
  for (const def of REGION_DEFS) {
    const readings = def.girths.map((k) => latestGirths[k] ?? null);
    const vals = readings.filter((r): r is GirthReading => !!r).map((r) => r.valueCm);
    const currentCm = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    // previous: the average of the previous readings for the same keys
    const prevVals: number[] = [];
    for (const k of def.girths) { const h = history[k]; if (h && h.length >= 2) prevVals.push(h[h.length - 2].valueCm); }
    const previousCm = prevVals.length === vals.length && prevVals.length ? prevVals.reduce((a, b) => a + b, 0) / prevVals.length : null;
    const deltaCm = currentCm != null && previousCm != null ? currentCm - previousCm : null;
    const leftCm = def.girths.length === 2 ? latestGirths[def.girths[0]]?.valueCm ?? null : null;
    const rightCm = def.girths.length === 2 ? latestGirths[def.girths[1]]?.valueCm ?? null : null;
    const symmetry = leftCm != null && rightCm != null ? symmetryScore(leftCm, rightCm) : null;
    let targetCm: number | null = null;
    if (targets && def.target !== "shoulders") targetCm = targets[def.target];
    else if (def.target === "shoulders" && g("waist")) targetCm = (g("waist") as number) * GOLDEN;
    let progress: number | null = null;
    if (currentCm != null && targetCm != null) progress = def.key === "waist" || def.key === "hips" ? scoreUnder(currentCm, targetCm) : scoreToward(currentCm, targetCm);
    // series: average across the pair per measurement event
    const seriesCm: number[] = [];
    for (const m of measurements) {
      const p = (m.payload as MeasurementPayload).girthsCm;
      const vs = def.girths.map((k) => p[k]).filter((v): v is number => typeof v === "number" && v > 0);
      if (vs.length) seriesCm.push(vs.reduce((a, b) => a + b, 0) / vs.length);
    }
    const lastAt = readings.find((r) => r)?.at ?? null;
    regions[def.key] = {
      key: def.key, label: def.label, currentCm, previousCm, deltaCm, leftCm, rightCm, symmetry, targetCm, progress, seriesCm, lastMeasuredAt: lastAt, how: def.how,
      display: {
        current: leftCm != null && rightCm != null
          ? `L ${fmtLength(leftCm, units).replace(/ (in|cm)$/, "")} · R ${fmtLength(rightCm, units)}`
          : fmtLength(currentCm, units),
        delta: fmtDeltaLength(deltaCm, units),
        target: fmtLength(targetCm, units),
      },
    };
  }

  // ---- vitals ----
  const lastVitals = [...checkIns].reverse().find((c) => { const p = c.payload as CheckInPayload; return p.restingHr || p.systolic || p.sleepHours; });
  const lv = (lastVitals?.payload as CheckInPayload | undefined) ?? {};
  const recent = checkIns.filter((c) => now - Date.parse(c.occurredAt) < 14 * DAY).map((c) => c.payload as CheckInPayload);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const sleepMean = mean(recent.map((p) => p.sleepHours!).filter((v) => v != null && v > 0));
  const hrMean = mean(recent.map((p) => p.restingHr!).filter((v) => v != null && v > 0));
  const spo2Mean = mean(recent.map((p) => p.spo2!).filter((v) => v != null && v > 0));
  const hrvMean = mean(recent.map((p) => p.hrvMs!).filter((v) => v != null && v > 0));
  const stepsMean = mean(recent.map((p) => p.steps!).filter((v) => v != null && v > 0));
  const lastAny = [...checkIns].reverse().find((c) => { const p = c.payload as CheckInPayload; return p.restingHr || p.systolic || p.sleepHours || p.spo2 || p.hrvMs; });
  const la = (lastAny?.payload as CheckInPayload | undefined) ?? {};
  const vitals = {
    restingHr: hrMean ?? lv.restingHr ?? null,
    systolic: lv.systolic ?? null, diastolic: lv.diastolic ?? null,
    sleepHours: sleepMean ?? lv.sleepHours ?? null,
    spo2: spo2Mean ?? la.spo2 ?? null, hrvMs: hrvMean ?? la.hrvMs ?? null, steps: stepsMean ?? null,
    at: lastAny?.occurredAt ?? lastVitals?.occurredAt ?? null,
  };

  // ---- scans ----
  const scans = measurements.filter((m) => isFullScan(m.payload as MeasurementPayload)).map((m) => m.occurredAt);
  const lastScanAt = scans[scans.length - 1] ?? null;
  const nextScanDueDays = lastScanAt ? Math.round(profile.scanCadenceDays - (now - Date.parse(lastScanAt)) / DAY) : null;

  // ---- data quality ----
  const filled = GIRTHS.filter((k) => latestGirths[k]).length;
  const completeness = filled / GIRTHS.length;
  const neckHist = history.neck ?? [];
  let consistencyCm: number | null = null;
  if (neckHist.length >= 2) {
    const diffs: number[] = [];
    for (let i = 1; i < neckHist.length; i++) diffs.push(Math.abs(neckHist[i].valueCm - neckHist[i - 1].valueCm));
    consistencyCm = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  }
  const methodsScore = estimates.length >= 3 ? 1 : estimates.length === 2 ? 0.8 : estimates.length === 1 ? 0.5 : 0;
  const recency = daysSinceMeasure == null ? 0 : daysSinceMeasure <= 7 ? 1 : daysSinceMeasure <= 30 ? 0.6 : daysSinceMeasure <= 90 ? 0.3 : 0.1;
  const confidence = 0.35 * methodsScore + 0.35 * completeness + 0.3 * recency;
  const dataQuality = { confidence, completeness, methods: estimates.map((e) => e.method), consistencyCm, daysSinceMeasure };

  // ---- groups ----
  const pct = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${v.toFixed(d)}%`);
  const physique: ScoredValue[] = [
    sv("bodyFat", "Body fat", bodyFat?.value ?? null, bodyFat ? `${bodyFat.value.toFixed(1)}% ± ${bodyFat.se.toFixed(1)}` : "—", bodyFat ? bodyFatScore(profile.sex, bodyFat.value) : null, bodyFat ? `${bodyFat.estimates.length} method${bodyFat.estimates.length > 1 ? "s" : ""}` : "add neck and waist"),
    sv("leanMass", "Lean mass", composition?.leanKg ?? null, fmtMass(composition?.leanKg, units), null),
    sv("fatMass", "Fat mass", composition?.fatKg ?? null, fmtMass(composition?.fatKg, units), null),
    sv("ffmi", "FFMI", composition?.ffmi ?? null, composition ? composition.ffmi.toFixed(1) : "—", composition ? ffmiScore(profile.sex, composition.ffmi) : null, composition?.ceilingLeanKg ? `ceiling ${fmtMass(composition.ceilingLeanKg, units)} lean` : undefined),
    sv("ceilingUsed", "Potential used", composition?.ceilingUsedPct ?? null, pct(composition?.ceilingUsedPct, 0), composition?.ceilingUsedPct ?? null, composition?.potentialLeftKg != null ? `${fmtMass(composition.potentialLeftKg, units)} lean left` : "add wrist and ankle"),
    sv("whtr", "Visceral risk · WHtR", g("waist") ? whtr(g("waist") as number, profile.heightCm) : null, g("waist") ? whtr(g("waist") as number, profile.heightCm).toFixed(2) : "—", g("waist") ? whtrScore(whtr(g("waist") as number, profile.heightCm)) : null),
    sv("bmi", "BMI", composition?.bmi ?? null, composition ? composition.bmi.toFixed(1) : "—", null, "context only"),
  ];
  const stw = g("shoulders") && g("waist") ? (g("shoulders") as number) / (g("waist") as number) : null;
  const ctw = g("chest") && g("waist") ? (g("chest") as number) / (g("waist") as number) : null;
  const armCalf = regions.upperArm.currentCm && regions.calf.currentCm ? symmetryScore(regions.upperArm.currentCm, regions.calf.currentCm) : null;
  const grecianParts = (["chest", "waist", "hips", "neck", "upperArm", "forearm", "thigh", "calf"] as RegionKey[]).map((k) => regions[k].progress).filter((v): v is number => v != null);
  const grecian = grecianParts.length ? grecianParts.reduce((a, b) => a + b, 0) / grecianParts.length : null;
  const proportion: ScoredValue[] = [
    sv("stw", "Shoulder / waist", stw, stw ? `${stw.toFixed(2)} · ref ${GOLDEN}` : "—", stw ? taperScore(stw) : null),
    sv("ctw", "Chest / waist", ctw, ctw ? ctw.toFixed(2) : "—", ctw ? clamp(pw2(ctw)) : null),
    sv("armCalf", "Arm / calf balance", armCalf, armCalf != null ? `${fmtLength(regions.upperArm.currentCm, units).replace(/ (in|cm)$/, "")} / ${fmtLength(regions.calf.currentCm, units)}` : "—", armCalf),
    sv("grecian", "Grecian index", grecian, grecian != null ? grecian.toFixed(0) : "—", grecian, targets ? "McCallum ratios from wrist" : "add wrist"),
  ];
  const symmetry: ScoredValue[] = PAIRS.map((p) => {
    const r = regions[p.key as RegionKey];
    return sv(p.key, p.label, r.symmetry, r.leftCm != null && r.rightCm != null ? r.display.current : "—", r.symmetry);
  });
  const symVals = symmetry.map((s) => s.score).filter((v): v is number => v != null);
  const symWhole = symVals.length ? symVals.reduce((a, b) => a + b, 0) / symVals.length : null;
  symmetry.push(sv("whole", "Whole body", symWhole, symWhole != null ? symWhole.toFixed(1) : "—", symWhole));
  const metabolismGroup: ScoredValue[] = [
    sv("bmr", "BMR", metabolism?.bmr ?? null, metabolism ? `${Math.round(metabolism.bmr).toLocaleString()} kcal` : "—", null, "Katch-McArdle"),
    sv("tdee", "TDEE", metabolism?.tdee ?? null, metabolism ? `${Math.round(metabolism.tdee).toLocaleString()} kcal` : "—", null, profile.activity.replace("_", " ")),
    sv("balance", "Energy balance", metabolism?.energyBalanceKcal ?? null, metabolism?.energyBalanceKcal != null ? `${metabolism.energyBalanceKcal > 0 ? "+" : "−"}${Math.abs(Math.round(metabolism.energyBalanceKcal))} kcal / d` : "—", null, "from the weight trend"),
    sv("rate", "Weight trend", metabolism?.fatRateKgPerWeek ?? null, metabolism?.fatRateKgPerWeek != null ? `${fmtDeltaMass(metabolism.fatRateKgPerWeek, units)} / wk` : "—", null),
    sv("metAge", "Metabolic age", metabolism?.metabolicAge ?? null, metabolism ? `${Math.round(metabolism.metabolicAge)} yr` : "—", metabolism ? metabolicAgeScore(metabolism.metabolicAge, age) : null, `age ${age}`),
    sv("intake", "Intake · 14 d", metabolism?.intakeKcal ?? null, metabolism?.intakeKcal != null ? `${Math.round(metabolism.intakeKcal).toLocaleString()} kcal` : "—", null, "logged calories"),
    sv("adaptive", "Adaptive TDEE", metabolism?.adaptiveTdee ?? null, metabolism?.adaptiveTdee != null ? `${Math.round(metabolism.adaptiveTdee).toLocaleString()} kcal` : "—", null, "intake minus the trend's energy balance"),
    sv("protein", "Protein · 14 d", metabolism?.proteinG ?? null, metabolism?.proteinG != null ? `${Math.round(metabolism.proteinG)} g${composition ? ` · ${(metabolism.proteinG / composition.leanKg).toFixed(1)} g/kg lean` : ""}` : "—", null),
  ];
  // ---- capability tests (latest value per test) ----
  const latestTest: Partial<Record<keyof TestPayload, { v: number; at: string }>> = {};
  for (const te of tests) { const tp = te.payload as TestPayload; for (const k of Object.keys(tp) as Array<keyof TestPayload>) { const v = tp[k]; if (typeof v === "number" && v > 0) latestTest[k] = { v, at: te.occurredAt }; } }
  const bw = weight?.trendKg ?? null;
  const lifts = { squat: latestTest.squat1rmKg?.v, bench: latestTest.bench1rmKg?.v, deadlift: latestTest.deadlift1rmKg?.v };
  let liftTotal: number | null = null;
  { const share = { squat: 0.36, bench: 0.26, deadlift: 0.38 }; let got = 0, sh = 0; for (const k of ["squat", "bench", "deadlift"] as const) { const v = lifts[k]; if (v) { got += v; sh += share[k]; } } if (sh > 0) liftTotal = got / sh; }
  const relRatio = liftTotal != null && bw ? liftTotal / bw : null;
  const relS = relRatio != null ? relStrengthScore(profile.sex, relRatio) : null;
  const pushS = latestTest.pushups ? pushupScore(profile.sex, latestTest.pushups.v) : null;
  const plankS = latestTest.plankSec ? plankScore(latestTest.plankSec.v) : null;
  const gripS = latestTest.gripKg ? gripScore(profile.sex, latestTest.gripKg.v) : null;
  const jumpS = latestTest.jumpCm ? jumpScore(profile.sex, latestTest.jumpCm.v) : null;
  const mileS = latestTest.mileSec ? mileScore(profile.sex, latestTest.mileSec.v) : null;
  const stepS = vitals.steps ? stepsScore(vitals.steps) : null;
  const hrvS = vitals.hrvMs ? hrvScore(vitals.hrvMs) : null;
  const spo2S = vitals.spo2 ? spo2Score(vitals.spo2) : null;
  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
  const capability: ScoredValue[] = [
    sv("strength", "Relative strength", relRatio, relRatio != null ? `${relRatio.toFixed(2)}× bodyweight · ${fmtMass(liftTotal, units)} total` : "log a 1RM", relS, liftTotal != null && (!lifts.squat || !lifts.bench || !lifts.deadlift) ? "total estimated from the lifts you logged" : undefined),
    sv("pushups", "Push-ups · max set", latestTest.pushups?.v ?? null, latestTest.pushups ? `${latestTest.pushups.v}` : "—", pushS),
    sv("plank", "Plank hold", latestTest.plankSec?.v ?? null, latestTest.plankSec ? mmss(latestTest.plankSec.v) : "—", plankS),
    sv("grip", "Grip", latestTest.gripKg?.v ?? null, latestTest.gripKg ? fmtMass(latestTest.gripKg.v, units) : "—", gripS),
    sv("jump", "Vertical jump", latestTest.jumpCm?.v ?? null, latestTest.jumpCm ? fmtLength(latestTest.jumpCm.v, units) : "—", jumpS),
    sv("mile", "Mile", latestTest.mileSec?.v ?? null, latestTest.mileSec ? mmss(latestTest.mileSec.v) : "—", mileS),
    sv("steps", "Steps · 14-day mean", vitals.steps, vitals.steps ? Math.round(vitals.steps).toLocaleString() : "—", stepS),
  ];
  const dq: ScoredValue[] = [
    sv("confidence", "Confidence", confidence, confidence.toFixed(2), confidence * 100, dataQuality.methods.length ? dataQuality.methods.join(" · ") : "no body-fat method yet"),
    sv("completeness", "Completeness", completeness, `${filled} / ${GIRTHS.length}`, completeness * 100),
    sv("consistency", "Measurement consistency", consistencyCm, consistencyCm != null ? `± ${fmtLength(consistencyCm, units, 2)}` : "—", consistencyCm != null ? clamp(pw3(consistencyCm)) : null, "neck drift between measurements"),
    sv("lastScan", "Last full scan", null, lastScanAt ? new Date(lastScanAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "none yet", null),
    sv("nextScan", "Next scan", nextScanDueDays, nextScanDueDays == null ? "—" : nextScanDueDays <= 0 ? "due now" : `due in ${nextScanDueDays} d`, null, `every ${profile.scanCadenceDays} d`),
  ];

  // ---- attributes ----
  const bfS = bodyFat ? bodyFatScore(profile.sex, bodyFat.value) : null;
  const ffS = composition ? ffmiScore(profile.sex, composition.ffmi) : null;
  const whS = g("waist") ? whtrScore(whtr(g("waist") as number, profile.heightCm)) : null;
  const hrS = vitals.restingHr ? restingHrScore(vitals.restingHr) : null;
  const slS = vitals.sleepHours ? sleepScore(vitals.sleepHours) : null;
  const bpS = vitals.systolic && vitals.diastolic ? bpScore(vitals.systolic, vitals.diastolic) : null;
  const cadenceKept = nextScanDueDays == null ? null : nextScanDueDays >= 0 ? 90 : clamp(90 + nextScanDueDays * 3);
  const weeks = 12; const activeWeeks = countActiveWeeks(sorted, now, weeks);
  const consistencyS = consistencyCm != null ? clamp(pw3(consistencyCm)) : null;
  const attributes: AttributeStat[] = [
    makeStat("STR", "Strength", wmean([[ffS, relS != null ? 0.4 : 0.7], [composition?.ceilingUsedPct ?? null, 0.2], [relS, 0.4], [gripS, 0.1]]), relRatio != null ? `${relRatio.toFixed(1)}× bodyweight · FFMI ${composition?.ffmi.toFixed(1) ?? "—"}` : composition ? `Lean ${fmtMass(composition.leanKg, units)} · FFMI ${composition.ffmi.toFixed(1)} · no 1RM yet` : "needs weight and body fat"),
    makeStat("DEX", "Dexterity", wmean([[symWhole, 0.45], [armCalf, 0.25], [jumpS, 0.3]]), symWhole != null ? `Symmetry ${symWhole.toFixed(1)}${jumpS != null ? ` · jump ${latestTest.jumpCm!.v} cm` : " · no jump test"}` : "needs paired girths"),
    makeStat("CON", "Constitution", wmean([[bfS, 0.4], [whS, 0.25], [slS, 0.15], [plankS, 0.1], [pushS, 0.1]]), bodyFat ? `Body fat ${bodyFat.value.toFixed(1)}% · WHtR ${g("waist") ? whtr(g("waist") as number, profile.heightCm).toFixed(2) : "—"}${plankS != null ? ` · plank ${mmss(latestTest.plankSec!.v)}` : ""}` : "needs neck and waist"),
    makeStat("END", "Endurance", wmean([[hrS, 0.4], [mileS, 0.35], [stepS, 0.25]]), vitals.restingHr || mileS != null || stepS != null ? `RHR ${vitals.restingHr ? Math.round(vitals.restingHr) : "—"}${mileS != null ? ` · mile ${mmss(latestTest.mileSec!.v)}` : ""}${stepS != null ? ` · ${Math.round(vitals.steps! / 100) / 10}k steps` : ""}` : "log a resting heart rate or a mile"),
    makeStat("VIT", "Vitality", wmean([[slS, 0.35], [bpS, 0.3], [hrvS, 0.25], [spo2S, 0.1]]), vitals.sleepHours || vitals.systolic || vitals.hrvMs ? `Sleep ${vitals.sleepHours?.toFixed(1) ?? "—"} h · BP ${vitals.systolic ?? "—"}/${vitals.diastolic ?? "—"}${vitals.hrvMs ? ` · HRV ${Math.round(vitals.hrvMs)}` : ""}` : "log sleep and blood pressure"),
    makeStat("CHA", "Presence", wmean([[grecian, 0.6], [stw ? taperScore(stw) : null, 0.4]]), grecian != null ? `Grecian ${grecian.toFixed(0)} · taper ${stw ? taperScore(stw).toFixed(0) : "—"}` : "needs wrist and girths"),
    makeStat("WIS", "Discipline", wmean([[cadenceKept, 0.4], [clamp((activeWeeks / weeks) * 100), 0.4], [consistencyS, 0.2]]), `${activeWeeks} of ${weeks} weeks active · ${nextScanDueDays == null ? "no scan yet" : nextScanDueDays >= 0 ? "cadence kept" : "scan overdue"}`),
    makeStat("INT", "Insight", wmean([[completeness * 100, 0.6], [methodsScore * 100, 0.4]]), `Completeness ${filled} / ${GIRTHS.length} · ${estimates.length} estimator${estimates.length === 1 ? "" : "s"}`),
  ];

  // ---- conditions ----
  const conditions: Condition[] = [];
  if (metabolism?.energyBalanceKcal != null) {
    const e = metabolism.energyBalanceKcal;
    if (e < -600) conditions.push({ key: "deficit", label: "Caloric deficit · aggressive", detail: `${Math.round(e)} kcal / d`, tone: "warn" });
    else if (e < -150) conditions.push({ key: "deficit", label: "Caloric deficit · moderate", detail: `${Math.round(e)} kcal / d`, tone: "accent" });
    else if (e > 150) conditions.push({ key: "surplus", label: "Caloric surplus", detail: `+${Math.round(e)} kcal / d`, tone: "accent" });
    else conditions.push({ key: "maintenance", label: "At maintenance", detail: `${e > 0 ? "+" : ""}${Math.round(e)} kcal / d`, tone: "dim" });
  }
  if (scans.length >= 2 && bodyFat && weight) {
    const prevScan = Date.parse(scans[scans.length - 2]);
    const wPrev = trendAt(weight.series, prevScan);
    // approximate lean mass change: assume body-fat estimate at the previous scan from its waist/neck
    const prevM = measurements.find((m) => m.occurredAt === scans[scans.length - 2])!;
    const pp = (prevM.payload as MeasurementPayload).girthsCm;
    const bfPrev = navyBodyFat(profile.sex, profile.heightCm, pp.neck ?? 0, pp.waist ?? 0, pp.hips);
    if (wPrev != null && bfPrev != null && composition) {
      const leanPrev = leanMassKg(wPrev, bfPrev);
      const dl = composition.leanKg - leanPrev;
      if (Math.abs(dl) > 0.15) conditions.push({ key: "lean", label: dl > 0 ? "Lean mass rising" : "Lean mass falling", detail: `${fmtDeltaMass(dl, units)} since last scan`, tone: dl > 0 ? "accent" : "warn" });
    }
  }
  if (regions.waist.deltaCm != null && Math.abs(regions.waist.deltaCm) >= 0.5) {
    conditions.push({ key: "waist", label: regions.waist.deltaCm < 0 ? "Waist trending down" : "Waist trending up", detail: regions.waist.display.delta, tone: regions.waist.deltaCm < 0 ? "cool" : "warn" });
  }
  for (const p of PAIRS) {
    const r = regions[p.key as RegionKey];
    if (r.leftCm != null && r.rightCm != null && r.symmetry != null && r.symmetry < 98.5) {
      const behind = r.leftCm < r.rightCm ? "Left" : "Right";
      conditions.push({ key: `sym-${p.key}`, label: `${behind} ${p.label.toLowerCase().replace(/s$/, "")} behind`, detail: fmtDeltaLength(-Math.abs(r.leftCm - r.rightCm), units), tone: "warn" });
    }
  }
  if (nextScanDueDays != null) conditions.push({ key: "scan", label: nextScanDueDays <= 0 ? "Scan due" : "Next scan", detail: nextScanDueDays <= 0 ? "now" : `in ${nextScanDueDays} d`, tone: nextScanDueDays <= 0 ? "accent" : "dim" });
  else conditions.push({ key: "scan", label: "No full scan yet", detail: "measure all 13 girths", tone: "dim" });

  // ---- milestone ----
  let milestone: Sheet["milestone"] = null;
  if (profile.targetBodyFatPct != null && bodyFat && weight && metabolism?.fatRateKgPerWeek != null && composition) {
    const targetFatKg = composition.leanKg * (profile.targetBodyFatPct / (100 - profile.targetBodyFatPct));
    const fatToLose = composition.fatKg - targetFatKg;
    const rate = -metabolism.fatRateKgPerWeek; // kg lost per week
    let etaDays: number | null = null;
    if (fatToLose <= 0) etaDays = 0;
    else if (rate > 0.05) etaDays = Math.round((fatToLose / rate) * 7);
    const etaDate = etaDays != null ? new Date(now + etaDays * DAY).toISOString() : null;
    milestone = { targetBodyFatPct: profile.targetBodyFatPct, etaDays, etaDate };
    if (etaDate && etaDays! > 0) conditions.push({ key: "milestone", label: `${profile.targetBodyFatPct}% body fat projected`, detail: new Date(etaDate).toLocaleDateString(undefined, { day: "numeric", month: "short" }), tone: "accent" });
  }

  // ---- body shape now and at each measurement (for ghosts) ----
  const currentGirths: Partial<Record<Girth, number>> = {};
  for (const k of GIRTHS) if (latestGirths[k]) currentGirths[k] = latestGirths[k]!.valueCm;
  const shapeNow = bodyShapeParams(profile, currentGirths, composition?.ffmi ?? null, bodyFat?.value ?? null);
  const snapshots: Snapshot[] = [];
  const known: Partial<Record<Girth, number>> = {};
  for (const m of measurements) {
    const p = m.payload as MeasurementPayload;
    for (const k of GIRTHS) { const v = p.girthsCm[k]; if (typeof v === "number" && v > 0) known[k] = v; }
    const snapG: Partial<Record<Girth, number>> = { ...known };
    const t = Date.parse(m.occurredAt);
    const wKg = weight ? trendAt(weight.series, t) : null;
    const ests: Estimate[] = [];
    const nv = navyBodyFat(profile.sex, profile.heightCm, snapG.neck ?? 0, snapG.waist ?? 0, snapG.hips);
    if (nv != null) ests.push({ method: "navy", value: nv, see: SEE.navy });
    if (p.skinfoldsMm) { const j7 = jacksonPollock7(profile.sex, ageYears(profile.birthDate, new Date(t)), p.skinfoldsMm); const j3 = jacksonPollock3(profile.sex, ageYears(profile.birthDate, new Date(t)), p.skinfoldsMm); if (j7 != null) ests.push({ method: "jp7", value: j7, see: SEE.jp7 }); else if (j3 != null) ests.push({ method: "jp3", value: j3, see: SEE.jp3 }); }
    if (typeof p.biaBodyFatPct === "number") ests.push({ method: "bia", value: p.biaBodyFatPct, see: SEE.bia });
    const en = ensembleBodyFat(ests);
    const leanKg = wKg != null && en ? leanMassKg(wKg, en.value) : null;
    const f = leanKg != null ? ffmi(leanKg, profile.heightCm) : null;
    const full = isFullScan(p);
    snapshots.push({
      at: m.occurredAt, isFull: full,
      label: new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: t < now - 300 * DAY ? "2-digit" : undefined }),
      girthsCm: snapG, weightKg: wKg, bodyFatPct: en?.value ?? null, leanKg, ffmi: f,
      params: bodyShapeParams(profile, snapG, f, en?.value ?? null),
    });
  }

  return {
    profile, now: nowDate.toISOString(), age, shape: shapeNow, snapshots,
    counts: { events: sorted.length, weighIns: weighIns.length, measurements: measurements.length, checkIns: checkIns.length, tests: tests.length, scans: scans.length },
    weight, bodyFat, composition, metabolism,
    groups: { physique, proportion, symmetry, metabolism: metabolismGroup, capability, dataQuality: dq },
    attributes, conditions, regions, latestGirths, vitals, scans, lastScanAt, nextScanDueDays, dataQuality, milestone,
  };
}

function pw2(ctw: number) { return ctw <= 1.0 ? 20 : ctw >= 1.4 ? 100 : 20 + ((ctw - 1.0) / 0.4) * 80; }
function pw3(consistencyCm: number) { return consistencyCm <= 0.3 ? 98 : consistencyCm >= 2.5 ? 20 : 98 - ((consistencyCm - 0.3) / 2.2) * 78; }

function countActiveWeeks(events: BodyEvent[], now: number, weeks: number): number {
  const set = new Set<number>();
  for (const e of events) {
    const age = now - Date.parse(e.occurredAt);
    if (age < 0 || age > weeks * 7 * DAY) continue;
    set.add(Math.floor(age / (7 * DAY)));
  }
  return set.size;
}

export { kgToLb };
