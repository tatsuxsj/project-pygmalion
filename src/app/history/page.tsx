import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, listEvents } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { buildSheet, type RegionKey } from "@/engine/sheet";
import type { BodyEvent, CheckInPayload, MeasurementPayload, TestPayload, WeighInPayload } from "@/engine/types";
import { cmToIn, fmtLength, fmtMass, kgToLb } from "@/engine/units";
import { removeEvent } from "../actions";

export const dynamic = "force-dynamic";

const REGION_CHIPS: RegionKey[] = ["chest", "shoulders", "waist", "hips", "upperArm", "forearm", "thigh", "calf", "neck"];

function Chart({ pts, raw, unit }: { pts: Array<{ t: number; v: number }>; raw?: Array<{ t: number; v: number }>; unit: string }) {
  const W = 800, H = 220, L = 44, R = 12, T = 12, B = 26;
  if (pts.length < 2) return <div className="muted" style={{ padding: 20 }}>Not enough points yet.</div>;
  const all = raw ? pts.concat(raw) : pts;
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  let v0 = Math.min(...all.map((p) => p.v)), v1 = Math.max(...all.map((p) => p.v)); if (v1 - v0 < 0.5) { v0 -= 0.5; v1 += 0.5; } const pad = (v1 - v0) * 0.12; v0 -= pad; v1 += pad;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R), y = (v: number) => T + (1 - (v - v0) / (v1 - v0)) * (H - T - B);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => v0 + f * (v1 - v0));
  const dates = [0, 0.5, 1].map((f) => t0 + f * (t1 - t0));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Trend chart">
      {ticks.map((v, i) => <g key={i}><line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} /><text className="axis" x={4} y={y(v) + 3}>{v.toFixed(1)}</text></g>)}
      {dates.map((t, i) => <text key={i} className="axis" x={x(t)} y={H - 8} textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>{new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</text>)}
      <path className="area" d={`${d} L${x(pts[pts.length - 1].t)} ${H - B} L${x(pts[0].t)} ${H - B} Z`} />
      {raw && raw.map((p, i) => <circle key={i} className="pt" cx={x(p.t)} cy={y(p.v)} r="2.2" />)}
      <path className="line" d={d} />
      <text className="axis" x={W - R} y={T + 10} textAnchor="end">{unit}</text>
    </svg>
  );
}

function describe(e: BodyEvent, units: "imperial" | "metric"): string {
  if (e.kind === "weigh_in") { const p = e.payload as WeighInPayload; return `${fmtMass(p.weightKg, units)}${p.source && p.source !== "manual" ? ` · ${p.source}` : ""}`; }
  if (e.kind === "measurement") {
    const p = e.payload as MeasurementPayload; const parts = Object.entries(p.girthsCm).map(([k, v]) => `${k} ${units === "imperial" ? cmToIn(v as number).toFixed(1) : (v as number).toFixed(1)}`);
    const extra: string[] = []; if (p.skinfoldsMm) extra.push(`${Object.keys(p.skinfoldsMm).length} skinfolds`); if (p.biaBodyFatPct != null) extra.push(`scale ${p.biaBodyFatPct}%`);
    return `${parts.length === 13 ? "Full scan · " : ""}${parts.join(" · ")}${extra.length ? " · " + extra.join(" · ") : ""}${p.note ? ` · ${p.note}` : ""}`;
  }
  if (e.kind === "test") {
    const t = e.payload as TestPayload; const b: string[] = [];
    if (t.squat1rmKg) b.push(`squat ${fmtMass(t.squat1rmKg, units)}`); if (t.bench1rmKg) b.push(`bench ${fmtMass(t.bench1rmKg, units)}`); if (t.deadlift1rmKg) b.push(`deadlift ${fmtMass(t.deadlift1rmKg, units)}`);
    if (t.gripKg) b.push(`grip ${fmtMass(t.gripKg, units)}`); if (t.pushups) b.push(`${t.pushups} push-ups`); if (t.plankSec) b.push(`plank ${Math.floor(t.plankSec / 60)}:${String(t.plankSec % 60).padStart(2, "0")}`);
    if (t.mileSec) b.push(`mile ${Math.floor(t.mileSec / 60)}:${String(t.mileSec % 60).padStart(2, "0")}`); if (t.jumpCm) b.push(`jump ${fmtLength(t.jumpCm, units)}`); if (t.note) b.push(t.note);
    return b.join(" · ") || "test";
  }
  const p = e.payload as CheckInPayload; const bits: string[] = [];
  if (p.feel) bits.push(`feel ${p.feel}/5`); if (p.training) bits.push(`training ${p.training}`); if (p.nutrition) bits.push(`nutrition ${p.nutrition}`);
  if (p.sleepHours) bits.push(`sleep ${p.sleepHours} h`); if (p.restingHr) bits.push(`RHR ${p.restingHr}`); if (p.systolic) bits.push(`BP ${p.systolic}/${p.diastolic ?? "—"}`);
  if (p.spo2) bits.push(`SpO₂ ${p.spo2}%`); if (p.hrvMs) bits.push(`HRV ${p.hrvMs}`); if (p.steps) bits.push(`${p.steps.toLocaleString()} steps`); if (p.calories) bits.push(`${p.calories} kcal`); if (p.proteinG) bits.push(`${p.proteinG} g protein`);
  if (p.session) bits.push(p.session); if (p.note) bits.push(p.note); if (p.source && p.source !== "manual") bits.push(p.source);
  return bits.join(" · ") || "check-in";
}

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ region?: string }> }) {
  const sp = await searchParams;
  const pid = await activeProfileId(); const profile = await getProfile(pid); if (!profile) redirect("/profile");
  const units = profile.units; const events = await listEvents(pid); const sheet = buildSheet(profile, events);
  const region = (REGION_CHIPS.includes(sp.region as RegionKey) ? sp.region : "waist") as RegionKey;
  const w = sheet.weight;
  const conv = (kg: number) => (units === "imperial" ? kgToLb(kg) : kg);
  const girthPts: Array<{ t: number; v: number }> = [];
  for (const e of events) if (e.kind === "measurement") { const g = (e.payload as MeasurementPayload).girthsCm; const keys = region === "upperArm" ? ["upperArmL", "upperArmR"] : region === "forearm" ? ["forearmL", "forearmR"] : region === "thigh" ? ["thighL", "thighR"] : region === "calf" ? ["calfL", "calfR"] : [region]; const vs = keys.map((k) => g[k as keyof typeof g]).filter((v): v is number => typeof v === "number"); if (vs.length) girthPts.push({ t: Date.parse(e.occurredAt), v: (units === "imperial" ? cmToIn : (x: number) => x)(vs.reduce((a, b) => a + b, 0) / vs.length) }); }
  const recent = [...events].reverse();
  return (
    <div className="page">
      <h1>History</h1>
      <p className="lead">Every input is an event. Nothing is edited in place; delete a mistaken entry and everything recomputes.</p>
      <div className="grid2" style={{ marginTop: 20 }}>
        <div className="card">
          <div className="ph"><span>Weight · trend and readings</span><span>{units === "imperial" ? "lb" : "kg"}</span></div>
          <Chart pts={w ? w.series.map((s) => ({ t: s.t, v: conv(s.trend) })) : []} raw={w ? w.series.map((s) => ({ t: s.t, v: conv(s.v) })) : []} unit={units === "imperial" ? "lb" : "kg"} />
        </div>
        <div className="card">
          <div className="ph"><span>Girth · {sheet.regions[region].label}</span><span>{fmtLength(sheet.regions[region].currentCm, units)}</span></div>
          <div className="chips" style={{ marginBottom: 10 }}>{REGION_CHIPS.map((k) => <Link key={k} href={`/history?region=${k}`} className={k === region ? "on" : ""}>{sheet.regions[k].label}</Link>)}</div>
          <Chart pts={girthPts} unit={units === "imperial" ? "in" : "cm"} />
        </div>
      </div>
      <h2 style={{ fontSize: 14, margin: "24px 0 10px" }}>Events · {events.length}</h2>
      <div className="timeline">
        {recent.length === 0 && <div className="ev"><span className="k">empty</span><span className="d" /><span className="p">No events yet. <Link href="/log">Log something.</Link></span><span /></div>}
        {recent.map((e) => (
          <div className="ev" key={e.id}>
            <span className="k">{e.kind.replace("_", " ")}</span>
            <span className="d">{new Date(e.occurredAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="p" title={describe(e, units)}>{describe(e, units)}</span>
            <form action={removeEvent}><input type="hidden" name="id" value={e.id} /><button className="x" type="submit" aria-label="Delete event">delete</button></form>
          </div>
        ))}
      </div>
    </div>
  );
}
