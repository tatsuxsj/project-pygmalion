import type { Sheet, RegionKey } from "@/engine/sheet";
import { fmtDeltaMass, fmtMass } from "@/engine/units";
import { BodyViewer } from "@/body/BodyViewer";
import { VitalsStrip } from "./VitalsStrip";
import { RegionCard } from "./RegionCard";
import { SelectionProvider } from "./selection";
import { ConditionRow, Panel, Row, ScoreRow, Spark } from "./panels";

const RING_KEYS: RegionKey[] = ["chest", "waist", "hips", "upperArm", "thigh", "calf"];

export function StatusScreen({ sheet }: { sheet: Sheet }) {
  const p = sheet.profile; const units = p.units;
  const change: Partial<Record<RegionKey, number>> = {}, grecian: Partial<Record<RegionKey, number>> = {}, symmetry: Partial<Record<RegionKey, number>> = {};
  for (const k of Object.keys(sheet.regions) as RegionKey[]) {
    const r = sheet.regions[k];
    if (r.deltaCm != null) change[k] = r.deltaCm / 1.5;
    if (r.progress != null && r.currentCm != null && r.targetCm != null) grecian[k] = k === "waist" || k === "hips" ? Math.max(-1, Math.min(1, (r.currentCm - r.targetCm) / (0.08 * r.targetCm))) : Math.max(-1, Math.min(0.2, (r.currentCm - r.targetCm) / (0.12 * r.targetCm)));
    if (r.symmetry != null) symmetry[k] = -Math.min(1, (100 - r.symmetry) / 3);
  }
  const ringLabels: Partial<Record<RegionKey, string>> = {};
  for (const k of RING_KEYS) { const r = sheet.regions[k]; ringLabels[k] = r.currentCm != null ? (r.leftCm != null && r.rightCm != null ? sheet.regions[k].display.current.split("· R ")[1] ?? r.display.current : r.display.current) : "—"; }
  const w = sheet.weight; const c = sheet.composition; const bf = sheet.bodyFat;
  const weightSeries = w ? w.series.map((s) => s.trend) : [];
  const rawSeries = w ? w.series.map((s) => s.v) : [];
  const regionsDelta = (["chest", "shoulders", "waist", "upperArm", "thigh", "calf"] as RegionKey[]).map((k) => sheet.regions[k]);
  const maxAbs = Math.max(0.5, ...regionsDelta.map((r) => Math.abs(r.deltaCm ?? 0)));
  return (
    <SelectionProvider>
      <div className="status">
        <div className="mcol">
          <BodyViewer shape={sheet.shape} snapshots={sheet.snapshots} heats={{ change, grecian, symmetry }} ringLabels={ringLabels} units={units} />
          <VitalsStrip v={sheet.vitals} />
        </div>
        <div className="mright">
          <RegionCard regions={sheet.regions} units={units} />
          <div className="mside">
            <Panel title="Status" right={`${p.phase} · ${sheet.counts.scans} scan${sheet.counts.scans === 1 ? "" : "s"}`}>
              <Row label={`${p.name} · ${sheet.age} · ${units === "imperial" ? `${Math.floor(p.heightCm / 30.48)} ft ${Math.round((p.heightCm % 30.48) / 2.54)} in` : `${p.heightCm.toFixed(0)} cm`}`} value={w ? `weighed ${new Date(w.lastAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "no weigh-in yet"} dim />
              <div className="big">{w ? fmtMass(w.trendKg, units).replace(/ (lb|kg)$/, "") : "—"}<small>{units === "imperial" ? "lb" : "kg"} trend{w ? ` · latest ${fmtMass(w.latestKg, units)}` : ""}</small></div>
              <Row label="30-day change" value={w?.change30dKg != null ? fmtDeltaMass(w.change30dKg, units) : "—"} tone="acc" />
              <Row label={`Body fat${bf ? ` · ${bf.estimates.length} method${bf.estimates.length > 1 ? "s" : ""}` : ""}`} value={bf ? `${bf.value.toFixed(1)}% ± ${bf.se.toFixed(1)}` : "—"} />
              <Row label="Lean mass" value={fmtMass(c?.leanKg, units)} />
              <Row label="Fat mass" value={fmtMass(c?.fatKg, units)} />
            </Panel>
            <Panel title="Physique" right="score">{sheet.groups.physique.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
            <Panel title="Proportion" right="score">{sheet.groups.proportion.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
            <Panel title="Symmetry" right="left vs right">{sheet.groups.symmetry.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
            <Panel title="Metabolism" right="Katch-McArdle">{sheet.groups.metabolism.map((s) => <Row key={s.key} label={s.label} value={s.display} tone={s.key === "balance" ? "acc" : undefined} />)}</Panel>
            {sheet.groups.capability.some((c) => c.score != null) && (
              <Panel title="Tests" right={`${sheet.counts.tests} logged · score`}>{sheet.groups.capability.filter((c) => c.score != null).map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
            )}
            <Panel title="Conditions" right="now">{sheet.conditions.length ? sheet.conditions.map((c) => <ConditionRow key={c.key} c={c} />) : <Row label="No conditions yet" value="log more data" dim />}</Panel>
            <Panel title="Attributes" right="3 to 20 · modifier · derived from the sheet" wide>
              <div className="stats">
                {sheet.attributes.map((a) => (
                  <div className="stat2" key={a.key}><span className="ab">{a.key}</span><b className="sc">{a.score}</b><span className="md">{a.modifier >= 0 ? `+${a.modifier}` : a.modifier}</span><span className="nm">{a.name}</span><span className="src">{a.source}</span></div>
                ))}
              </div>
            </Panel>
            <Panel title="Regions · change since previous measurement" right={units === "imperial" ? "inches" : "cm"} wide>
              {regionsDelta.map((r) => {
                const d = r.deltaCm; const pct = d == null ? 0 : Math.min(50, (Math.abs(d) / maxAbs) * 50);
                return (
                  <div className="dl" key={r.key}><span>{r.label}</span><div className="db">{d != null && <i className={d < 0 ? "neg" : "pos"} style={{ width: `${pct}%` }} />}</div><span className="v">{r.display.delta}</span></div>
                );
              })}
            </Panel>
            <Panel title={`Trend weight · ${w ? Math.min(90, Math.round((Date.parse(sheet.now) - w.series[0].t) / 86_400_000)) : 0} d`} right={w?.change30dKg != null ? <b>{fmtDeltaMass(w.change30dKg, units)} / 30 d</b> : undefined}>
              <Spark values={weightSeries} raw={rawSeries} />
            </Panel>
            <Panel title="Data quality" right={sheet.lastScanAt ? `scan ${new Date(sheet.lastScanAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "no full scan"}>{sheet.groups.dataQuality.map((s) => <ScoreRow key={s.key} s={s} />)}</Panel>
          </div>
        </div>
      </div>
    </SelectionProvider>
  );
}
