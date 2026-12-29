import { GIRTHS, SKINFOLDS, TEST_FIELDS, type CheckInPayload, type EventKind, type Girth, type MeasurementPayload, type Skinfold, type TestPayload, type Units, type WeighInPayload } from "@/engine/types";
import { parseLengthToCm, parseMassToKg } from "@/engine/units";

export type Fields = Record<string, string | undefined>;
export interface ParsedEvent { kind: EventKind; occurredAt: Date; payload: WeighInPayload | MeasurementPayload | CheckInPayload | TestPayload }

const num = (v: string | undefined) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: string | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);
export function whenOf(f: Fields): Date { const d = str(f.occurredAt); const t = d ? new Date(d) : new Date(); return Number.isNaN(t.getTime()) ? new Date() : t; }

export function parseWeighIn(f: Fields, units: Units): ParsedEvent {
  const kg = parseMassToKg(str(f.weight), units);
  if (kg == null || kg < 25 || kg > 350) throw new Error("Enter a weight between 55 and 770 lb (25 and 350 kg).");
  return { kind: "weigh_in", occurredAt: whenOf(f), payload: { weightKg: +kg.toFixed(2), source: str(f.source) ?? "manual" } };
}

export function parseMeasurement(f: Fields, units: Units): ParsedEvent {
  const girthsCm: Partial<Record<Girth, number>> = {};
  for (const g of GIRTHS) { const v = parseLengthToCm(str(f[g]), units); if (v != null && v > 0) girthsCm[g] = +v.toFixed(2); }
  const skinfoldsMm: Partial<Record<Skinfold, number>> = {};
  for (const s of SKINFOLDS) { const v = num(f[`sf_${s}`]); if (v != null && v > 0) skinfoldsMm[s] = v; }
  const bia = num(f.biaBodyFatPct);
  if (!Object.keys(girthsCm).length && !Object.keys(skinfoldsMm).length && bia == null) throw new Error("Enter at least one measurement.");
  const payload: MeasurementPayload = { girthsCm };
  if (Object.keys(skinfoldsMm).length) payload.skinfoldsMm = skinfoldsMm;
  if (bia != null) payload.biaBodyFatPct = bia;
  const note = str(f.note); if (note) payload.note = note;
  return { kind: "measurement", occurredAt: whenOf(f), payload };
}

export function parseCheckIn(f: Fields): ParsedEvent {
  const payload: Record<string, unknown> = {};
  const feel = num(f.feel); if (feel) payload.feel = feel;
  const training = str(f.training); if (training) payload.training = training;
  const nutrition = str(f.nutrition); if (nutrition) payload.nutrition = nutrition;
  for (const k of ["sleepHours", "restingHr", "systolic", "diastolic", "spo2", "hrvMs", "calories", "proteinG", "steps"]) { const v = num(f[k]); if (v != null) payload[k] = v; }
  const session = str(f.session); if (session) payload.session = session;
  const note = str(f.note); if (note) payload.note = note;
  const source = str(f.source); if (source) payload.source = source;
  if (!Object.keys(payload).filter((k) => k !== "source").length) throw new Error("Enter at least one field.");
  return { kind: "check_in", occurredAt: whenOf(f), payload: payload as CheckInPayload };
}

export function parseTest(f: Fields, units: Units): ParsedEvent {
  const payload: TestPayload = {};
  const n = (k: string) => num(f[k]);
  if (n("pushups")) payload.pushups = Math.round(n("pushups")!);
  const plankMin = n("plankMin") ?? 0, plankSec = n("plankSec") ?? 0; if (plankMin || plankSec) payload.plankSec = plankMin * 60 + plankSec;
  for (const k of ["squat1rmKg", "bench1rmKg", "deadlift1rmKg", "gripKg"] as const) { const v = parseMassToKg(str(f[k.replace("Kg", "")]), units); if (v != null && v > 0) payload[k] = +v.toFixed(1); }
  const jump = parseLengthToCm(str(f.jump), units); if (jump != null && jump > 0) payload.jumpCm = +jump.toFixed(1);
  const mileMin = n("mileMin") ?? 0, mileSec = n("mileSec") ?? 0; if (mileMin || mileSec) payload.mileSec = mileMin * 60 + mileSec;
  const note = str(f.note); if (note) payload.note = note;
  if (!TEST_FIELDS.some((k) => payload[k] != null)) throw new Error("Enter at least one test result.");
  return { kind: "test", occurredAt: whenOf(f), payload };
}

export function parseEvent(kind: EventKind, f: Fields, units: Units): ParsedEvent {
  if (kind === "weigh_in") return parseWeighIn(f, units);
  if (kind === "measurement") return parseMeasurement(f, units);
  if (kind === "test") return parseTest(f, units);
  return parseCheckIn(f);
}

export function formToFields(fd: FormData): Fields {
  const out: Fields = {};
  fd.forEach((v, k) => { if (typeof v === "string") out[k] = v; });
  return out;
}
