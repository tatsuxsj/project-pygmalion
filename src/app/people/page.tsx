import { listProfiles, listEvents } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { authRequired, requireUser } from "@/auth/session";
import { createProfile, switchProfile } from "../actions";

export const dynamic = "force-dynamic";

export default async function PeoplePage() {
  const user = await requireUser();
  const active = await activeProfileId();
  const people = await listProfiles(user.id);
  const counts = await Promise.all(people.map(async (p) => (await listEvents(p.id)).length));
  return (
    <div className="page">
      <h1>People</h1>
      <p className="lead">{authRequired() ? "Your account" : "This install"} can hold a household or a coach's roster. Each person has their own profile, events and photos; switching changes what every page shows in this browser.{authRequired() ? " Other accounts never see these." : ""}</p>
      <div className="timeline" style={{ marginTop: 20 }}>
        {people.length === 0 && <div className="ev"><span className="k">empty</span><span className="d" /><span className="p">No profiles yet.</span><span /></div>}
        {people.map((p, i) => (
          <div className="ev" key={p.id}>
            <span className="k">{p.id === active ? "active" : `id ${p.id}`}</span>
            <span className="d">{p.sex} · {p.units}</span>
            <span className="p">{p.name} · {counts[i]} events · {p.phase}</span>
            {p.id === active ? <span className="muted mono" style={{ fontSize: 11 }}>viewing</span> : <form action={switchProfile}><input type="hidden" name="id" value={p.id} /><button className="x" type="submit">switch</button></form>}
          </div>
        ))}
      </div>
      <div className="actions" style={{ marginTop: 16 }}>
        <form action={createProfile}><button className="btn" type="submit">Add a person</button></form>
        <span className="hint">Creates an empty profile and opens the intake form for it.</span>
      </div>
    </div>
  );
}
