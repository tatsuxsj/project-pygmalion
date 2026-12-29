import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, listEvents } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { buildSheet } from "@/engine/sheet";
import { GIRTHS, SKINFOLDS, type Girth } from "@/engine/types";
import { cmToIn, lengthUnit, massUnit } from "@/engine/units";
import { logCheckIn, logMeasurement, logTest, logWeighIn } from "../actions";
import { OfflineForm } from "@/components/Pwa";

export const dynamic = "force-dynamic";

const GIRTH_LABEL: Record<Girth, string> = { neck: "Neck", shoulders: "Shoulders", chest: "Chest", waist: "Waist (navel)", hips: "Hips", upperArmL: "Upper arm L", upperArmR: "Upper arm R", forearmL: "Forearm L", forearmR: "Forearm R", thighL: "Thigh L", thighR: "Thigh R", calfL: "Calf L", calfR: "Calf R" };
const SF_LABEL: Record<(typeof SKINFOLDS)[number], string> = { chest: "Chest", abdomen: "Abdomen", thigh: "Thigh", triceps: "Triceps", subscapular: "Subscapular", suprailiac: "Suprailiac", midaxillary: "Midaxillary" };

function nowLocal() { const d = new Date(); d.setSeconds(0, 0); const off = d.getTimezoneOffset(); const local = new Date(d.getTime() - off * 60000); return local.toISOString().slice(0, 16); }

export default async function LogPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "weigh" } = await searchParams;
  const pid = await activeProfileId(); const profile = await getProfile(pid);
  if (!profile) redirect("/profile");
  const units = profile.units; const lu = lengthUnit(units); const mu = massUnit(units);
  const sheet = buildSheet(profile, await listEvents(pid));
  const ph = (g: Girth) => { const r = sheet.latestGirths[g]; return r ? (units === "imperial" ? cmToIn(r.valueCm).toFixed(1) : r.valueCm.toFixed(1)) : ""; };
  const Tab = ({ id, label }: { id: string; label: string }) => <Link href={`/log?tab=${id}`} className={tab === id ? "on" : ""}>{label}</Link>;
  return (
    <div className="page">
      <h1>Log</h1>
      <p className="lead">Nothing is owed on a schedule. Save what you have and every attribute recomputes from it.</p>
      <div className="tabs"><Tab id="weigh" label="Weigh-in" /><Tab id="measure" label="Measure" /><Tab id="checkin" label="Check-in" /><Tab id="test" label="Tests" /></div>

      {tab === "weigh" && (
        <OfflineForm kind="weigh_in" className="card form" action={logWeighIn}>
          <div className="grid2">
            <div className="field"><label htmlFor="weight">Weight ({mu})</label><input id="weight" name="weight" type="number" step="0.1" inputMode="decimal" required autoFocus placeholder={sheet.weight ? (units === "imperial" ? (sheet.weight.latestKg / 0.45359237).toFixed(1) : sheet.weight.latestKg.toFixed(1)) : ""} /><span className="hint">{sheet.weight ? `Trend ${units === "imperial" ? (sheet.weight.trendKg / 0.45359237).toFixed(1) : sheet.weight.trendKg.toFixed(1)} ${mu}. A single reading never moves the trend much.` : "Your first weigh-in starts the trend line."}</span></div>
            <div className="field"><label htmlFor="occurredAt">When</label><input id="occurredAt" name="occurredAt" type="datetime-local" defaultValue={nowLocal()} /></div>
          </div>
          <div className="actions"><button className="btn" type="submit">Save weigh-in</button></div>
        </OfflineForm>
      )}

      {tab === "measure" && (
        <OfflineForm kind="measurement" className="card form" action={logMeasurement}>
          <div className="fieldset"><h3>Girths ({lu}) · fill any subset · all 13 make a full scan</h3>
            <div className="grid4">
              {GIRTHS.map((g) => (
                <div className="field" key={g}><label htmlFor={g}>{GIRTH_LABEL[g]}</label><input id={g} name={g} type="number" step="0.1" inputMode="decimal" placeholder={ph(g)} /></div>
              ))}
            </div>
          </div>
          <div className="fieldset"><h3>Skinfolds (mm) · optional · 3 sites give Jackson-Pollock 3, all 7 give JP7</h3>
            <div className="grid4">
              {SKINFOLDS.map((s) => (
                <div className="field" key={s}><label htmlFor={`sf_${s}`}>{SF_LABEL[s]}</label><input id={`sf_${s}`} name={`sf_${s}`} type="number" step="0.5" inputMode="decimal" /></div>
              ))}
            </div>
            <span className="hint">Male 3-site: chest, abdomen, thigh. Female 3-site: triceps, suprailiac, thigh.</span>
          </div>
          <div className="grid3">
            <div className="field"><label htmlFor="biaBodyFatPct">Scale body fat % · optional</label><input id="biaBodyFatPct" name="biaBodyFatPct" type="number" step="0.1" inputMode="decimal" /><span className="hint">Bioimpedance reading from a smart scale, weighted as one more estimator.</span></div>
            <div className="field"><label htmlFor="occurredAt2">When</label><input id="occurredAt2" name="occurredAt" type="datetime-local" defaultValue={nowLocal()} /></div>
            <div className="field"><label htmlFor="note">Note</label><input id="note" name="note" type="text" maxLength={200} placeholder="morning, fasted, same tape" /></div>
          </div>
          <div className="actions"><button className="btn" type="submit">Save measurements</button><span className="hint">Placeholders show your latest values.</span></div>
        </OfflineForm>
      )}

      {tab === "checkin" && (
        <OfflineForm kind="check_in" className="card form" action={logCheckIn}>
          <div className="grid3">
            <div className="field"><label htmlFor="feel">How you feel (1 to 5)</label><select id="feel" name="feel" defaultValue=""><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
            <div className="field"><label htmlFor="training">Training lately</label><select id="training" name="training" defaultValue=""><option value="">—</option><option value="rest">Rest</option><option value="light">Light</option><option value="solid">Solid</option><option value="hard">Hard</option><option value="pb">Personal best</option></select></div>
            <div className="field"><label htmlFor="nutrition">Nutrition</label><select id="nutrition" name="nutrition" defaultValue=""><option value="">—</option><option value="on">On plan</option><option value="mostly">Mostly</option><option value="off">Off</option></select></div>
          </div>
          <div className="fieldset"><h3>Vitals · optional · feed the monitor strip and the Vitality and Endurance attributes</h3>
            <div className="grid4">
              <div className="field"><label htmlFor="sleepHours">Sleep (h)</label><input id="sleepHours" name="sleepHours" type="number" step="0.1" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="restingHr">Resting HR (bpm)</label><input id="restingHr" name="restingHr" type="number" step="1" inputMode="numeric" /></div>
              <div className="field"><label htmlFor="systolic">BP systolic</label><input id="systolic" name="systolic" type="number" step="1" inputMode="numeric" /></div>
              <div className="field"><label htmlFor="diastolic">BP diastolic</label><input id="diastolic" name="diastolic" type="number" step="1" inputMode="numeric" /></div>
              <div className="field"><label htmlFor="spo2">SpO₂ (%)</label><input id="spo2" name="spo2" type="number" step="1" min="70" max="100" inputMode="numeric" /></div>
              <div className="field"><label htmlFor="hrvMs">HRV (ms)</label><input id="hrvMs" name="hrvMs" type="number" step="1" inputMode="numeric" /><span className="hint">rMSSD from your watch or ring</span></div>
              <div className="field"><label htmlFor="steps">Steps (day)</label><input id="steps" name="steps" type="number" step="100" inputMode="numeric" /></div>
            </div>
          </div>
          <div className="fieldset"><h3>Food and training · optional · one line each</h3>
            <div className="grid4">
              <div className="field"><label htmlFor="calories">Calories (kcal)</label><input id="calories" name="calories" type="number" step="10" inputMode="numeric" /><span className="hint">Three or more days give an adaptive TDEE.</span></div>
              <div className="field"><label htmlFor="proteinG">Protein (g)</label><input id="proteinG" name="proteinG" type="number" step="5" inputMode="numeric" /></div>
              <div className="field" style={{ gridColumn: "span 2" }}><label htmlFor="session">Training session</label><input id="session" name="session" type="text" maxLength={160} placeholder="push day · bench 3×5 at 225" /></div>
            </div>
          </div>
          <div className="grid2">
            <div className="field"><label htmlFor="occurredAt3">When</label><input id="occurredAt3" name="occurredAt" type="datetime-local" defaultValue={nowLocal()} /></div>
            <div className="field"><label htmlFor="note2">Note</label><input id="note2" name="note" type="text" maxLength={300} /></div>
          </div>
          <div className="actions"><button className="btn" type="submit">Save check-in</button></div>
        </OfflineForm>
      )}

      {tab === "test" && (
        <OfflineForm kind="test" className="card form" action={logTest}>
          <p className="hint">Occasional, not weekly. Each result sharpens an attribute: lifts and grip feed Strength, the mile feeds Endurance, the jump feeds Dexterity, push-ups and plank feed Constitution. Log only what you tested.</p>
          <div className="fieldset"><h3>Strength · one-rep maxes ({mu})</h3>
            <div className="grid4">
              <div className="field"><label htmlFor="squat1rm">Squat 1RM</label><input id="squat1rm" name="squat1rm" type="number" step="2.5" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="bench1rm">Bench 1RM</label><input id="bench1rm" name="bench1rm" type="number" step="2.5" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="deadlift1rm">Deadlift 1RM</label><input id="deadlift1rm" name="deadlift1rm" type="number" step="2.5" inputMode="decimal" /></div>
              <div className="field"><label htmlFor="grip">Grip ({mu})</label><input id="grip" name="grip" type="number" step="0.5" inputMode="decimal" /><span className="hint">Dynamometer, best hand.</span></div>
            </div>
          </div>
          <div className="fieldset"><h3>Endurance and power</h3>
            <div className="grid4">
              <div className="field"><label htmlFor="pushups">Push-ups · max set</label><input id="pushups" name="pushups" type="number" step="1" inputMode="numeric" /></div>
              <div className="field"><label>Plank hold</label><div style={{ display: "flex", gap: 6 }}><input name="plankMin" type="number" step="1" min="0" placeholder="min" inputMode="numeric" aria-label="Plank minutes" /><input name="plankSec" type="number" step="1" min="0" max="59" placeholder="sec" inputMode="numeric" aria-label="Plank seconds" /></div></div>
              <div className="field"><label>Mile time</label><div style={{ display: "flex", gap: 6 }}><input name="mileMin" type="number" step="1" min="0" placeholder="min" inputMode="numeric" aria-label="Mile minutes" /><input name="mileSec" type="number" step="1" min="0" max="59" placeholder="sec" inputMode="numeric" aria-label="Mile seconds" /></div></div>
              <div className="field"><label htmlFor="jump">Vertical jump ({lu})</label><input id="jump" name="jump" type="number" step="0.5" inputMode="decimal" /></div>
            </div>
          </div>
          <div className="grid2">
            <div className="field"><label htmlFor="occurredAt4">When</label><input id="occurredAt4" name="occurredAt" type="datetime-local" defaultValue={nowLocal()} /></div>
            <div className="field"><label htmlFor="note3">Note</label><input id="note3" name="note" type="text" maxLength={200} /></div>
          </div>
          <div className="actions"><button className="btn" type="submit">Save tests</button></div>
        </OfflineForm>
      )}
    </div>
  );
}
