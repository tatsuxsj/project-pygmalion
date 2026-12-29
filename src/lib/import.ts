import type { BodyEvent, CheckInPayload, EventKind, MeasurementPayload, Units, WeighInPayload } from "@/engine/types";
import { lbToKg } from "@/engine/units";

export interface ImportRow { kind: EventKind; occurredAt: Date; payload: unknown; source: string }
export interface ImportResult { rows: ImportRow[]; skipped: number; notes: string[] }

const DAY = 86_400_000;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Drop rows that duplicate an existing event from the same source on the same day. */
export function dedupe(rows: ImportRow[], existing: BodyEvent[]): { rows: ImportRow[]; skipped: number } {
  const seen = new Set<string>();
  for (const e of existing) { const src = (e.payload as { source?: string }).source ?? "manual"; seen.add(`${e.kind}|${dayKey(new Date(e.occurredAt))}|${src}`); }
  const out: ImportRow[] = []; let skipped = 0;
  for (const r of rows) { const k = `${r.kind}|${dayKey(r.occurredAt)}|${r.source}`; if (seen.has(k)) { skipped++; continue; } seen.add(k); out.push(r); }
  return { rows: out, skipped };
}

// ---------- CSV ----------
function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === delim && !q) { out.push(cur); cur = ""; } else cur += c; }
  out.push(cur); return out.map((s) => s.trim());
}
const COLS: Array<{ key: string; re: RegExp }> = [
  { key: "date", re: /^(date|day|time|datetime|timestamp|start|measured)/i },
  { key: "weight", re: /(?<!fat\s)(?<!lean\s)(?<!muscle\s)(?<!bone\s)(?<!water\s)(weight|mass)/i },
  { key: "fat", re: /fat/i },
  { key: "hrv", re: /hrv|variability/i },
  { key: "rhr", re: /resting|rhr|heart\s*rate|pulse/i },
  { key: "spo2", re: /spo|oxygen|o2/i },
  { key: "sleep", re: /sleep/i },
  { key: "steps", re: /step/i },
  { key: "calories", re: /calor|kcal|energy/i },
  { key: "protein", re: /protein/i },
  { key: "sys", re: /systolic/i },
  { key: "dia", re: /diastolic/i },
];
export function parseCsv(text: string, units: Units, source = "csv"): ImportResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], skipped: 0, notes: ["No data rows found."] };
  const delim = [",", ";", "\t"].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const header = splitCsvLine(lines[0], delim);
  const map: Record<string, number> = {};
  header.forEach((h, i) => { for (const c of COLS) if (map[c.key] == null && c.re.test(h)) { map[c.key] = i; break; } });
  if (map.date == null) return { rows: [], skipped: 0, notes: ["Could not find a date column."] };
  const weightLb = map.weight != null ? /lb|pound/i.test(header[map.weight]) || (!/kg/i.test(header[map.weight]) && units === "imperial") : false;
  const rows: ImportRow[] = []; const notes: string[] = [];
  const num = (v: string | undefined) => { if (!v) return null; const n = parseFloat(v.replace(/[^0-9.+-]/g, "")); return Number.isFinite(n) ? n : null; };
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line, delim); const d = new Date(cells[map.date]); if (Number.isNaN(d.getTime())) continue;
    const w = num(cells[map.weight]); if (w != null && w > 0) rows.push({ kind: "weigh_in", occurredAt: d, source, payload: { weightKg: +(weightLb ? lbToKg(w) : w).toFixed(2), source } as WeighInPayload });
    const fat = num(cells[map.fat]); if (fat != null && fat > 2 && fat < 70) rows.push({ kind: "measurement", occurredAt: d, source, payload: { girthsCm: {}, biaBodyFatPct: fat, note: `scale import (${source})` } as MeasurementPayload });
    const ci: CheckInPayload = { source };
    const rhr = num(cells[map.rhr]); if (rhr) ci.restingHr = Math.round(rhr);
    const hrv = num(cells[map.hrv]); if (hrv) ci.hrvMs = Math.round(hrv);
    const spo2 = num(cells[map.spo2]); if (spo2) ci.spo2 = spo2 <= 1 ? Math.round(spo2 * 100) : Math.round(spo2);
    const sleep = num(cells[map.sleep]); if (sleep) ci.sleepHours = sleep > 20 ? +(sleep / 60).toFixed(1) : +sleep.toFixed(1);
    const steps = num(cells[map.steps]); if (steps) ci.steps = Math.round(steps);
    const cal = num(cells[map.calories]); if (cal) ci.calories = Math.round(cal);
    const pro = num(cells[map.protein]); if (pro) ci.proteinG = Math.round(pro);
    const sys = num(cells[map.sys]), dia = num(cells[map.dia]); if (sys && dia) { ci.systolic = Math.round(sys); ci.diastolic = Math.round(dia); }
    if (Object.keys(ci).length > 1) rows.push({ kind: "check_in", occurredAt: d, source, payload: ci });
  }
  notes.push(`Columns used: ${Object.keys(map).join(", ")}.`);
  return { rows, skipped: 0, notes };
}

// ---------- Apple Health export.xml ----------
const RECORD = /<Record\b([^>]*)\/?>/g;
const attr = (s: string, name: string) => { const m = s.match(new RegExp(`\\b${name}="([^"]*)"`)); return m ? m[1] : null; };
/** Apple writes "2026-12-05 07:00:00 -0500": the day is the local one, so key on the string, not on UTC. */
function localDayOf(stamp: string): { key: string; date: Date } {
  const key = stamp.slice(0, 10);
  const tz = stamp.match(/([+-]\d{2}):?(\d{2})\s*$/);
  const date = new Date(`${key}T08:00:00${tz ? `${tz[1]}:${tz[2]}` : "Z"}`);
  return { key, date: Number.isNaN(date.getTime()) ? new Date(`${key}T08:00:00Z`) : date };
}
export function parseAppleHealth(xml: string): ImportResult {
  const days = new Map<string, { date: Date; weightKg?: number; fat?: number; rhr: number[]; hrv: number[]; spo2: number[]; steps: number; cal: number; pro: number; sleepMs: number }>();
  const get = (stamp: string) => { const { key, date } = localDayOf(stamp); let v = days.get(key); if (!v) { v = { date, rhr: [], hrv: [], spo2: [], steps: 0, cal: 0, pro: 0, sleepMs: 0 }; days.set(key, v); } return v; };
  let m: RegExpExecArray | null; let count = 0;
  while ((m = RECORD.exec(xml))) {
    const a = m[1]; const type = attr(a, "type"); if (!type) continue;
    const start = attr(a, "startDate"); if (!start) continue; const d = new Date(start); if (Number.isNaN(d.getTime())) continue;
    const val = parseFloat(attr(a, "value") ?? ""); const unit = attr(a, "unit") ?? "";
    const day = get(start); count++;
    switch (type) {
      case "HKQuantityTypeIdentifierBodyMass": if (Number.isFinite(val)) day.weightKg = day.weightKg ?? +(unit === "lb" ? lbToKg(val) : val).toFixed(2); break;
      case "HKQuantityTypeIdentifierBodyFatPercentage": if (Number.isFinite(val)) day.fat = day.fat ?? (val <= 1 ? val * 100 : val); break;
      case "HKQuantityTypeIdentifierRestingHeartRate": if (Number.isFinite(val)) day.rhr.push(val); break;
      case "HKQuantityTypeIdentifierHeartRateVariabilitySDNN": if (Number.isFinite(val)) day.hrv.push(val); break;
      case "HKQuantityTypeIdentifierOxygenSaturation": if (Number.isFinite(val)) day.spo2.push(val <= 1 ? val * 100 : val); break;
      case "HKQuantityTypeIdentifierStepCount": if (Number.isFinite(val)) day.steps += val; break;
      case "HKQuantityTypeIdentifierDietaryEnergyConsumed": if (Number.isFinite(val)) day.cal += unit === "kJ" ? val / 4.184 : val; break;
      case "HKQuantityTypeIdentifierDietaryProtein": if (Number.isFinite(val)) day.pro += val; break;
      case "HKCategoryTypeIdentifierSleepAnalysis": { const v = attr(a, "value") ?? ""; if (/Asleep/i.test(v)) { const end = attr(a, "endDate"); if (end) { const e = new Date(end); if (!Number.isNaN(e.getTime())) get(end).sleepMs += Math.max(0, e.getTime() - d.getTime()); } } break; }
      default: break;
    }
  }
  const rows: ImportRow[] = []; const source = "apple-health";
  const mean = (xs: number[]) => (xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null);
  for (const v of days.values()) {
    if (v.weightKg) rows.push({ kind: "weigh_in", occurredAt: v.date, source, payload: { weightKg: v.weightKg, source } as WeighInPayload });
    if (v.fat && v.fat > 2 && v.fat < 70) rows.push({ kind: "measurement", occurredAt: v.date, source, payload: { girthsCm: {}, biaBodyFatPct: +v.fat.toFixed(1), note: "Apple Health body fat" } as MeasurementPayload });
    const ci: CheckInPayload = { source };
    const rhr = mean(v.rhr); if (rhr) ci.restingHr = Math.round(rhr);
    const hrv = mean(v.hrv); if (hrv) ci.hrvMs = Math.round(hrv);
    const spo2 = mean(v.spo2); if (spo2) ci.spo2 = Math.round(spo2);
    if (v.steps > 0) ci.steps = Math.round(v.steps);
    if (v.cal > 0) ci.calories = Math.round(v.cal);
    if (v.pro > 0) ci.proteinG = Math.round(v.pro);
    if (v.sleepMs > 30 * 60_000) ci.sleepHours = +(v.sleepMs / 3_600_000).toFixed(1);
    if (Object.keys(ci).length > 1) rows.push({ kind: "check_in", occurredAt: v.date, source, payload: ci });
  }
  return { rows, skipped: 0, notes: [`${count.toLocaleString()} relevant records across ${days.size} days.`] };
}

// ---------- Pygmalion JSON export ----------
export interface ExportFile { version: 1; exportedAt: string; profile: unknown; events: Array<{ kind: EventKind; occurredAt: string; payload: unknown }> }
export function parsePygmalionJson(text: string): ImportResult {
  const data = JSON.parse(text) as ExportFile;
  if (data.version !== 1 || !Array.isArray(data.events)) throw new Error("Not a Pygmalion export file.");
  const rows: ImportRow[] = data.events.map((e) => ({ kind: e.kind, occurredAt: new Date(e.occurredAt), payload: e.payload, source: "restore" }));
  return { rows, skipped: 0, notes: [`${rows.length} events in the file.`] };
}

/** Restore dedupe is exact: same kind, same timestamp, same payload. */
export function dedupeExact(rows: ImportRow[], existing: BodyEvent[]): { rows: ImportRow[]; skipped: number } {
  const seen = new Set(existing.map((e) => `${e.kind}|${Date.parse(e.occurredAt)}|${JSON.stringify(e.payload)}`));
  const out: ImportRow[] = []; let skipped = 0;
  for (const r of rows) { const k = `${r.kind}|${r.occurredAt.getTime()}|${JSON.stringify(r.payload)}`; if (seen.has(k)) { skipped++; continue; } out.push(r); }
  return { rows: out, skipped };
}
export const _DAY = DAY;
