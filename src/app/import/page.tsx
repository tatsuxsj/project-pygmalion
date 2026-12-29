import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { importFile } from "../actions";

export const dynamic = "force-dynamic";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ added?: string; skipped?: string; notes?: string; error?: string }> }) {
  const sp = await searchParams;
  const pid = await activeProfileId(); const profile = await getProfile(pid); if (!profile) redirect("/profile");
  return (
    <div className="page">
      <h1>Import and export</h1>
      <p className="lead">Bring in what your scale, watch or ring already recorded. Imports are deduplicated per source and day, so re-importing the same file adds nothing twice.</p>
      {sp.added != null && <div className="banner">Imported {sp.added} events · skipped {sp.skipped ?? 0} duplicates{sp.notes ? ` · ${sp.notes}` : ""}</div>}
      {sp.error && <div className="banner" style={{ color: "var(--warn)" }}>{sp.error}</div>}
      <div className="grid2" style={{ marginTop: 20 }}>
        <form className="card form" action={importFile} encType="multipart/form-data">
          <div className="ph"><span>Import</span><span>csv · Apple Health · Pygmalion json</span></div>
          <div className="field"><label htmlFor="file">File</label><input id="file" name="file" type="file" accept=".csv,.txt,.xml,.json,text/csv,application/json,text/xml,application/xml" required /></div>
          <div className="field"><label htmlFor="kind">What it is</label>
            <select id="kind" name="kind" defaultValue="auto">
              <option value="auto">Detect from the file</option>
              <option value="csv">CSV from a scale or wearable (Withings, Renpho, Garmin, Oura, Fitbit)</option>
              <option value="apple">Apple Health export.xml</option>
              <option value="pygmalion">Pygmalion export (restore)</option>
            </select>
            <span className="hint">CSV needs a date column; weight, body fat, resting HR, HRV, SpO₂, sleep, steps, calories, protein and blood pressure columns are picked up by name. Apple Health: Health app → profile → Export All Health Data, then unzip and choose export.xml (up to about 150 MB).</span>
          </div>
          <div className="actions"><button className="btn" type="submit">Import</button></div>
        </form>
        <div className="card">
          <div className="ph"><span>Export</span><span>{profile.name}</span></div>
          <p className="hint" style={{ margin: "10px 0 14px" }}>Everything for the active profile: profile, every event with its payload, and photo metadata. The JSON file can be restored here on another install.</p>
          <div className="actions">
            <a className="btn ghost" href="/api/export?format=json">Download JSON</a>
            <a className="btn ghost" href="/api/export?format=csv">Download CSV</a>
          </div>
          <p className="hint" style={{ marginTop: 14 }}>Photos are not included in the files; they stay in the database. <Link href="/history">History</Link> is the full audit trail: every event with its original timestamp and the time it was recorded.</p>
        </div>
      </div>
    </div>
  );
}
