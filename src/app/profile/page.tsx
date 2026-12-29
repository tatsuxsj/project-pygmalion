import { getProfile } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { cmToIn } from "@/engine/units";
import { clearAllData, loadExampleData, saveProfile } from "../actions";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const sp = await searchParams; const pid = await activeProfileId();
  const p = sp.new ? null : await getProfile(pid);
  const units = p?.units ?? "imperial";
  const ft = p ? Math.floor(p.heightCm / 30.48) : "", inch = p ? Math.round(((p.heightCm % 30.48) / 2.54) * 10) / 10 : "";
  const len = (cm: number | null | undefined) => (cm == null ? "" : units === "imperial" ? cmToIn(cm).toFixed(1) : cm.toFixed(1));
  return (
    <div className="page">
      <h1>Profile</h1>
      <p className="lead">Asked once, editable any time. Height, sex and birth date drive the estimators; wrist and ankle set your Grecian targets and your muscular ceiling.</p>
      <form className="card form" action={saveProfile} style={{ marginTop: 20 }}>
        <div className="grid3">
          <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" defaultValue={p?.name ?? ""} required maxLength={60} /></div>
          <div className="field"><label htmlFor="sex">Sex</label><select id="sex" name="sex" defaultValue={p?.sex ?? "male"}><option value="male">Male</option><option value="female">Female</option></select></div>
          <div className="field"><label htmlFor="birthDate">Birth date</label><input id="birthDate" name="birthDate" type="date" defaultValue={p?.birthDate ?? ""} required /></div>
        </div>
        <div className="grid3">
          <div className="field"><label htmlFor="units">Units</label><select id="units" name="units" defaultValue={units}><option value="imperial">Imperial (lb, in)</option><option value="metric">Metric (kg, cm)</option></select><span className="hint">Changing units changes how the height, wrist and ankle fields below are read.</span></div>
          {units === "imperial" ? (
            <>
              <div className="field"><label htmlFor="heightFt">Height · feet</label><input id="heightFt" name="heightFt" type="number" step="1" min="3" max="8" defaultValue={ft} required /></div>
              <div className="field"><label htmlFor="heightIn">Height · inches</label><input id="heightIn" name="heightIn" type="number" step="0.1" min="0" max="11.9" defaultValue={inch} required /></div>
            </>
          ) : (
            <div className="field"><label htmlFor="heightCm">Height (cm)</label><input id="heightCm" name="heightCm" type="number" step="0.1" defaultValue={p?.heightCm.toFixed(1) ?? ""} required /></div>
          )}
        </div>
        <div className="grid3">
          <div className="field"><label htmlFor="wrist">Wrist ({units === "imperial" ? "in" : "cm"})</label><input id="wrist" name="wrist" type="number" step="0.1" defaultValue={len(p?.wristCm)} /><span className="hint">Smallest point, below the wrist bone.</span></div>
          <div className="field"><label htmlFor="ankle">Ankle ({units === "imperial" ? "in" : "cm"})</label><input id="ankle" name="ankle" type="number" step="0.1" defaultValue={len(p?.ankleCm)} /><span className="hint">Smallest point, above the ankle bone.</span></div>
          <div className="field"><label htmlFor="trainingAgeYears">Training age (years)</label><input id="trainingAgeYears" name="trainingAgeYears" type="number" step="0.5" min="0" defaultValue={p?.trainingAgeYears ?? 0} /></div>
        </div>
        <div className="grid4">
          <div className="field"><label htmlFor="activity">Activity</label><select id="activity" name="activity" defaultValue={p?.activity ?? "moderate"}><option value="sedentary">Sedentary</option><option value="light">Light</option><option value="moderate">Moderate</option><option value="active">Active</option><option value="very_active">Very active</option></select></div>
          <div className="field"><label htmlFor="phase">Phase</label><select id="phase" name="phase" defaultValue={p?.phase ?? "cut"}><option value="cut">Cut</option><option value="maintain">Maintain</option><option value="bulk">Lean bulk</option><option value="recomp">Recomp</option></select></div>
          <div className="field"><label htmlFor="scanCadenceDays">Full scan cadence (days)</label><input id="scanCadenceDays" name="scanCadenceDays" type="number" step="1" min="7" max="120" defaultValue={p?.scanCadenceDays ?? 28} /></div>
          <div className="field"><label htmlFor="targetBodyFatPct">Target body fat % · optional</label><input id="targetBodyFatPct" name="targetBodyFatPct" type="number" step="0.5" min="3" max="60" defaultValue={p?.targetBodyFatPct ?? ""} /></div>
        </div>
        <div className="actions"><button className="btn" type="submit">{p ? "Save profile" : "Create profile"}</button></div>
      </form>
      <div className="card" style={{ marginTop: 20 }}>
        <div className="ph"><span>Data</span><span>embedded Postgres in ./.data</span></div>
        <div className="actions" style={{ marginTop: 10 }}>
          <form action={loadExampleData}><button className="btn ghost" type="submit">Replace with example data</button></form>
          <form action={clearAllData}><button className="btn danger" type="submit">Clear all data</button></form>
          <a className="btn ghost" href="/import">Import / export</a>
          <span className="hint">Example data is a 90-day cut with four full scans. Clearing removes this profile and every event.</span>
        </div>
      </div>
    </div>
  );
}
