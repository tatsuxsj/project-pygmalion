import Link from "next/link";
import { getProfile, listEvents } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { buildSheet } from "@/engine/sheet";
import { StatusScreen } from "@/components/StatusScreen";
import { loadExampleData } from "./actions";

export const dynamic = "force-dynamic";

export default async function StatusPage({ searchParams }: { searchParams: Promise<{ logged?: string }> }) {
  const sp = await searchParams;
  const pid = await activeProfileId();
  const profile = await getProfile(pid);
  if (!profile) {
    return (
      <div className="page">
        <div className="empty">
          <h1>No profile yet</h1>
          <p className="lead">Pygmalion needs your height, sex and birth date to run the estimators, plus wrist and ankle for the Grecian targets and your muscular ceiling. Set up your profile, or load the example data to see the status screen filled in.</p>
          <div className="actions">
            <Link className="btn" href="/profile">Set up profile</Link>
            <form action={loadExampleData}><button className="btn ghost" type="submit">Load example data</button></form>
          </div>
        </div>
      </div>
    );
  }
  const events = await listEvents(pid);
  const sheet = buildSheet(profile, events);
  return (
    <div className="page">
      {sp.logged && <div className="banner">Saved · everything recomputed from {sheet.counts.events} events</div>}
      {sheet.counts.events === 0 && (
        <div className="banner">No data yet · <Link href="/log">log a weigh-in or measurements</Link></div>
      )}
      <StatusScreen sheet={sheet} />
    </div>
  );
}
