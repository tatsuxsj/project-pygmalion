import { describe, expect, it } from "vitest";
import { dedupe, dedupeExact, parseAppleHealth, parseCsv, parsePygmalionJson } from "./import";
import type { BodyEvent } from "@/engine/types";

describe("csv import", () => {
  it("maps Withings-style columns and converts pounds", () => {
    const csv = 'Date,Weight (lb),Fat mass (%),Heart rate,Comments\n2026-12-01 07:10,190.2,19.4,57,\n2026-12-02 07:05,189.8,,56,"morning, fasted"\n';
    const r = parseCsv(csv, "imperial", "withings");
    const w = r.rows.filter((x) => x.kind === "weigh_in"); const f = r.rows.filter((x) => x.kind === "measurement"); const c = r.rows.filter((x) => x.kind === "check_in");
    expect(w).toHaveLength(2); expect((w[0].payload as { weightKg: number }).weightKg).toBeCloseTo(86.27, 1);
    expect(f).toHaveLength(1); expect(c).toHaveLength(2); expect((c[0].payload as { restingHr: number }).restingHr).toBe(57);
  });
  it("reads metric weight and sleep in minutes, and tolerates semicolons", () => {
    const csv = 'day;weight kg;sleep (min);steps\n2026-11-30;85.4;432;9800\n';
    const r = parseCsv(csv, "metric", "oura");
    expect((r.rows[0].payload as { weightKg: number }).weightKg).toBe(85.4);
    const ci = r.rows.find((x) => x.kind === "check_in")!.payload as { sleepHours: number; steps: number };
    expect(ci.sleepHours).toBe(7.2); expect(ci.steps).toBe(9800);
  });
  it("rejects a file without a date column", () => {
    expect(parseCsv("weight,fat\n180,20\n", "imperial").rows).toHaveLength(0);
  });
});

describe("apple health import", () => {
  it("aggregates records per day", () => {
    const xml = `<HealthData>
<Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" startDate="2026-12-05 07:00:00 -0500" value="188.6"/>
<Record type="HKQuantityTypeIdentifierBodyFatPercentage" unit="%" startDate="2026-12-05 07:00:00 -0500" value="0.191"/>
<Record type="HKQuantityTypeIdentifierStepCount" unit="count" startDate="2026-12-05 09:00:00 -0500" value="4200"/>
<Record type="HKQuantityTypeIdentifierStepCount" unit="count" startDate="2026-12-05 15:00:00 -0500" value="5100"/>
<Record type="HKQuantityTypeIdentifierRestingHeartRate" unit="count/min" startDate="2026-12-05 23:00:00 -0500" value="55"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="2026-12-04 23:30:00 -0500" endDate="2026-12-05 06:45:00 -0500"/>
</HealthData>`;
    const r = parseAppleHealth(xml);
    const w = r.rows.find((x) => x.kind === "weigh_in")!; expect((w.payload as { weightKg: number }).weightKg).toBeCloseTo(85.55, 1);
    const f = r.rows.find((x) => x.kind === "measurement")!; expect((f.payload as { biaBodyFatPct: number }).biaBodyFatPct).toBeCloseTo(19.1, 1);
    const c = r.rows.find((x) => x.kind === "check_in")!.payload as { steps: number; restingHr: number; sleepHours: number };
    expect(c.steps).toBe(9300); expect(c.restingHr).toBe(55); expect(c.sleepHours).toBeCloseTo(7.3, 1);
  });
});

describe("dedupe and restore", () => {
  const existing: BodyEvent[] = [{ id: 1, kind: "weigh_in", occurredAt: "2026-12-05T12:00:00.000Z", createdAt: "2026-12-05T12:00:00.000Z", payload: { weightKg: 85.5, source: "withings" } }];
  it("skips a same-source same-day duplicate but keeps manual entries apart", () => {
    const rows = [
      { kind: "weigh_in" as const, occurredAt: new Date("2026-12-05T07:00:00Z"), payload: { weightKg: 85.6, source: "withings" }, source: "withings" },
      { kind: "weigh_in" as const, occurredAt: new Date("2026-12-06T07:00:00Z"), payload: { weightKg: 85.2, source: "withings" }, source: "withings" },
    ];
    const d = dedupe(rows, existing); expect(d.skipped).toBe(1); expect(d.rows).toHaveLength(1);
  });
  it("restores a Pygmalion export and skips exact duplicates", () => {
    const file = JSON.stringify({ version: 1, exportedAt: "x", profile: {}, events: [{ kind: "weigh_in", occurredAt: "2026-12-05T12:00:00.000Z", payload: { weightKg: 85.5, source: "withings" } }, { kind: "check_in", occurredAt: "2026-12-07T08:00:00.000Z", payload: { sleepHours: 7 } }] });
    const r = parsePygmalionJson(file); const d = dedupeExact(r.rows, existing);
    expect(d.skipped).toBe(1); expect(d.rows[0].kind).toBe("check_in");
    expect(() => parsePygmalionJson("{\"version\":2}")).toThrow();
  });
});
