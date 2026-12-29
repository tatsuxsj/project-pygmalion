import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, listEvents } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { buildSheet, type RegionKey } from "@/engine/sheet";
import { GIRTHS, type BodyEvent, type Girth, type MeasurementPayload } from "@/engine/types";
import { fmtDeltaLength, fmtLength, fmtMass, lengthUnit } from "@/engine/units";
import { Panel, Row, ScoreRow } from "@/components/panels";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";

const GIRTH_LABEL: Record<Girth, string> = { neck: "Neck", shoulders: "Shoulders", chest: "Chest", waist: "Waist", hips: "Hips", upperArmL: "Upper arm L", upperArmR: "Upper arm R", forearmL: "Forearm L", forearmR: "Forearm R", thighL: "Thigh L", thighR: "Thigh R", calfL: "Calf L", calfR: "Calf R" };
const METHOD: Record<string, { name: string; how: string }> = {
  navy: { name: "US Navy", how: "Circumferences: neck, waist (and hips for women) with height. Hodgdon and Beckett 1984. SEE about 3.5 points." },
  jp3: { name: "Jackson-Pollock 3", how: "Three skinfolds with age to body density, Siri equation to body fat. SEE about 3.6 points." },
  jp7: { name: "Jackson-Pollock 7", how: "Seven skinfolds with age to body density, Siri equation to body fat. SEE about 3.4 points." },
  bia: { name: "Scale bioimpedance", how: "Your scale's reading, weighted as one more estimator. SEE about 4 points, sensitive to hydration." },
};
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default async function ScansPage({ searchParams }: { searchParams: Promise<{ at?: string }> }) {
  const sp = await searchParams;
  const pid = await activeProfileId(); const profile = await getProfile(pid); if (!profile) redirect("/profile");
  const units = profile.units; const events = await listEvents(pid);
  const measurements = events.filter((e): e is BodyEvent<"measurement"> => e.kind === "measurement");
  const full = measurements.filter((m) => GIRTHS.every((g) => typeof (m.payload as MeasurementPayload).girthsCm[g] === "number"));
  const list = full.length ? full : measurements;
  const selected = list.find((m) => m.occurredAt === sp.at) ?? list[list.length - 1] ?? null;
  if (!selected) {
    return <div className="page"><h1>Scans</h1><p className="lead">A full scan is a measurement with all 13 girths. None yet. <Link href="/log?tab=measure">Measure everything once</Link> and the report appears here.</p></div>;
  }
  const idx = list.indexOf(selected);
  const prev = idx > 0 ? list[idx - 1] : null; const first = list[0];
  const at = new Date(selected.occurredAt);
  const upTo = events.filter((e) => Date.parse(e.occurredAt) <= at.getTime());
  const sheet = buildSheet(profile, upTo, at);
  const sheetNow = buildSheet(profile, events);
  const bf = sheet.bodyFat; const c = sheet.composition; const w = sheet.weight;
  const g = (m: BodyEvent<"measurement"> | null, k: Girth) => (m ? (m.payload as MeasurementPayload).girthsCm[k] ?? null : null);
  const weightOf = (e: typeof bf, se: number) => (e ? (1 / (se * se)) / e.estimates.reduce((s, x) => s + 1 / (x.see * x.see), 0) : 0);
  return (
    <div className="page">
      <h1>Scan report</h1>
      <p className="lead">Everything the scanner knew on this date, with the method behind every number. Scan {idx + 1} of {list.length}{full.length ? "" : " (partial measurements, no full scan yet)"}.</p>
      <div className="chips no-print" style={{ margin: "14px 0 18px", alignItems: "center" }}>
        {list.map((m) => <Link key={m.id} href={`/scans?at=${encodeURIComponent(m.occurredAt)}`} className={m.id === selected.id ? "on" : ""}>{new Date(m.occurredAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</Link>)}
        <span style={{ flex: 1 }} />
        <Link className="btn ghost" href={`/scans/card?at=${encodeURIComponent(selected.occurredAt)}`}>Share card</Link>
        <PrintButton />
      </div>
      <div className="mside" style={{ border: "1px solid var(--hl)", borderRadius: "var(--radius)", overflow: "clip" }}>
        <Panel title={`Composition · ${fmtDate(selected.occurredAt)}`} right={bf ? `${bf.estimates.length} method${bf.estimates.length > 1 ? "s" : ""}` : "no estimate"}>
          <div className="big">{bf ? bf.value.toFixed(1) : "—"}<small>% body fat{bf ? ` ± ${bf.se.toFixed(1)}` : ""}</small></div>
          <Row label="Weight trend on this date" value={w ? fmtMass(w.trendKg, units) : "—"} />
          <Row label="Lean mass" value={fmtMass(c?.leanKg, units)} />
          <Row label="Fat mass" value={fmtMass(c?.fatKg, units)} />
          <Row label="FFMI" value={c ? c.ffmi.toFixed(1) : "—"} />
          <Row label="Of muscular ceiling" value={c?.ceilingUsedPct != null ? `${Math.round(c.ceilingUsedPct)}%` : "—"} />
          {sheetNow.bodyFat && bf && selected.id !== list[list.length - 1].id && <Row label="Body fat now" value={`${sheetNow.bodyFat.value.toFixed(1)}% (${(sheetNow.bodyFat.value - bf.value) >= 0 ? "+" : "−"}${Math.abs(sheetNow.bodyFat.value - bf.value).toFixed(1)})`} tone="acc" />}
        </Panel>
        <Panel title="Estimators" right="inverse-variance weights">
          {bf ? bf.estimates.map((e) => (
            <div className="ar" key={e.method}><span className="an">{METHOD[e.method].name}</span><span className="av">{e.value.toFixed(1)}% · SEE {e.see}</span><span className="as">{Math.round(weightOf(bf, e.see) * 100)}%</span><div className="bar"><i style={{ width: `${weightOf(bf, e.see) * 100}%` }} /></div></div>
          )) : <Row label="Needs neck and waist girths" value="—" dim />}
          {bf && <Row label="Spread between methods" value={`${bf.spread.toFixed(1)} points`} dim />}
          {bf && <Row label="Ensemble standard error" value={`± ${bf.se.toFixed(1)} points`} dim />}
        </Panel>
        <Panel title="Girths" right={`${lengthUnit(units)} · Δ vs previous · Δ vs first`} wide>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ fontFamily: "var(--mono)", fontSize: 10, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--lab)" }}><th style={{ textAlign: "left", padding: "6px 0" }}>Region</th><th style={{ textAlign: "right" }}>This scan</th><th style={{ textAlign: "right" }}>Previous</th><th style={{ textAlign: "right" }}>Δ previous</th><th style={{ textAlign: "right" }}>Δ first</th></tr></thead>
              <tbody>
                {GIRTHS.map((k) => { const v = g(selected, k), pv = g(prev, k), fv = g(first, k); return (
                  <tr key={k} style={{ borderTop: "1px solid var(--hl)" }}>
                    <td style={{ padding: "7px 0" }}>{GIRTH_LABEL[k]}</td>
                    <td className="mono" style={{ textAlign: "right" }}>{fmtLength(v, units)}</td>
                    <td className="mono muted" style={{ textAlign: "right" }}>{fmtLength(pv, units)}</td>
                    <td className="mono" style={{ textAlign: "right", color: v != null && pv != null && v !== pv ? ((v - pv) < 0) === (k === "waist" || k === "hips") ? "var(--acc)" : "var(--acc2)" : "var(--lab)" }}>{v != null && pv != null ? fmtDeltaLength(v - pv, units) : "—"}</td>
                    <td className="mono muted" style={{ textAlign: "right" }}>{v != null && fv != null && first.id !== selected.id ? fmtDeltaLength(v - fv, units) : "—"}</td>
                  </tr>
                ); })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Proportion" right="score">{sheet.groups.proportion.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
        <Panel title="Symmetry" right="left vs right">{sheet.groups.symmetry.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
        <Panel title="Data quality" right="as of this scan">{sheet.groups.dataQuality.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
        <Panel title="Methods" right="how the numbers were made">
          {(bf ? bf.estimates.map((e) => e.method) : ["navy"]).map((m) => <div className="rc-note" key={m} style={{ minHeight: 0 }}><b style={{ color: "var(--txt)", fontWeight: 500 }}>{METHOD[m].name}.</b> {METHOD[m].how}</div>)}
          <div className="rc-note" style={{ minHeight: 0 }}><b style={{ color: "var(--txt)", fontWeight: 500 }}>Ensemble.</b> Each method is weighted by 1 / SEE², so the tighter methods count more and the combined error is smaller than any single one. Lean and fat mass use the weight trend on the scan date, not a single reading.</div>
          <div className="rc-note" style={{ minHeight: 0 }}><b style={{ color: "var(--txt)", fontWeight: 500 }}>Proportions.</b> McCallum ratios from the wrist; FFMI normalised to 1.80 m; muscular ceiling from the Casey Butt model with wrist and ankle.</div>
        </Panel>
      </div>
      <p className="muted" style={{ marginTop: 14, fontSize: 12 }}>Regions on this scan: {(Object.keys(sheet.regions) as RegionKey[]).filter((k) => sheet.regions[k].currentCm != null).length} of 9 measured.</p>
    </div>
  );
}
