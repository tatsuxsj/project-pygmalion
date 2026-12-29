import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, listEvents } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { buildSheet, type RegionKey } from "@/engine/sheet";
import { GIRTHS, type BodyEvent, type MeasurementPayload } from "@/engine/types";
import { fmtDeltaLength, fmtDeltaMass, fmtMass } from "@/engine/units";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";

export default async function CardPage({ searchParams }: { searchParams: Promise<{ at?: string }> }) {
  const sp = await searchParams; const pid = await activeProfileId(); const profile = await getProfile(pid); if (!profile) redirect("/profile");
  const events = await listEvents(pid); const units = profile.units;
  const measurements = events.filter((e): e is BodyEvent<"measurement"> => e.kind === "measurement");
  const full = measurements.filter((m) => GIRTHS.every((g) => typeof (m.payload as MeasurementPayload).girthsCm[g] === "number"));
  const list = full.length ? full : measurements;
  const sel = list.find((m) => m.occurredAt === sp.at) ?? list[list.length - 1]; if (!sel) redirect("/scans");
  const idx = list.indexOf(sel); const at = new Date(sel.occurredAt);
  const sheet = buildSheet(profile, events.filter((e) => Date.parse(e.occurredAt) <= at.getTime()), at);
  const first = list[0]; const firstSheet = first.id !== sel.id ? buildSheet(profile, events.filter((e) => Date.parse(e.occurredAt) <= Date.parse(first.occurredAt)), new Date(first.occurredAt)) : null;
  const dW = firstSheet?.weight && sheet.weight ? sheet.weight.trendKg - firstSheet.weight.trendKg : null;
  const dBf = firstSheet?.bodyFat && sheet.bodyFat ? sheet.bodyFat.value - firstSheet.bodyFat.value : null;
  const dLean = firstSheet?.composition && sheet.composition ? sheet.composition.leanKg - firstSheet.composition.leanKg : null;
  const regs: RegionKey[] = ["chest", "shoulders", "waist", "upperArm", "thigh", "calf"];
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="page">
      <div className="chips no-print" style={{ marginBottom: 14, alignItems: "center" }}><Link href={`/scans?at=${encodeURIComponent(sel.occurredAt)}`}>← Report</Link><span style={{ flex: 1 }} /><PrintButton label="Print / save image" /></div>
      <div className="sharecard">
        <div className="sc-top"><span className="brand"><i aria-hidden="true" />Pygmalion · Scan {idx + 1}</span><span className="mono">{fmt(at)}</span></div>
        <div className="sc-hero">
          <div><div className="sc-big">{sheet.bodyFat ? sheet.bodyFat.value.toFixed(1) : "—"}<small>% body fat{sheet.bodyFat ? ` ± ${sheet.bodyFat.se.toFixed(1)}` : ""}</small></div><div className="muted mono" style={{ fontSize: 11 }}>{sheet.bodyFat ? `${sheet.bodyFat.estimates.length} methods · inverse-variance ensemble` : "no estimate"}</div></div>
          <div className="sc-stats">
            <div><span>Weight</span><b>{sheet.weight ? fmtMass(sheet.weight.trendKg, units) : "—"}</b><em>{dW != null ? `${fmtDeltaMass(dW, units)} since ${fmt(new Date(first.occurredAt))}` : "first scan"}</em></div>
            <div><span>Lean mass</span><b>{fmtMass(sheet.composition?.leanKg, units)}</b><em>{dLean != null ? fmtDeltaMass(dLean, units) : ""}</em></div>
            <div><span>FFMI</span><b>{sheet.composition ? sheet.composition.ffmi.toFixed(1) : "—"}</b><em>{sheet.composition?.ceilingUsedPct != null ? `${Math.round(sheet.composition.ceilingUsedPct)}% of ceiling` : ""}</em></div>
            <div><span>Body fat Δ</span><b>{dBf != null ? `${dBf > 0 ? "+" : "−"}${Math.abs(dBf).toFixed(1)} pts` : "—"}</b><em>{firstSheet ? "since first scan" : ""}</em></div>
          </div>
        </div>
        <div className="sc-grid">
          {regs.map((k) => { const r = sheet.regions[k]; const f = firstSheet?.regions[k]; const d = f?.currentCm != null && r.currentCm != null ? r.currentCm - f.currentCm : null; return (
            <div key={k}><span>{r.label}</span><b>{r.display.current.replace(/^L .* · R /, "")}</b><em>{d != null ? fmtDeltaLength(d, units) : r.display.delta}</em></div>
          ); })}
        </div>
        <div className="sc-attrs">{sheet.attributes.map((a) => <div key={a.key}><span>{a.key}</span><b>{a.score}</b><em>{a.modifier >= 0 ? `+${a.modifier}` : a.modifier}</em></div>)}</div>
        <div className="sc-foot"><span>{profile.name} · {sheet.age} · {profile.phase}</span><span className="mono">Grecian {sheet.groups.proportion.find((x) => x.key === "grecian")?.display ?? "—"} · symmetry {sheet.groups.symmetry.find((x) => x.key === "whole")?.display ?? "—"} · confidence {sheet.dataQuality.confidence.toFixed(2)}</span></div>
      </div>
      <p className="hint no-print" style={{ marginTop: 12 }}>Screenshot the card, or print it to an image or PDF. It carries no photos and no notes.</p>
    </div>
  );
}
