import { NextResponse } from "next/server";
import { getProfile, listEvents, listPhotos } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { currentUser } from "@/auth/session";

export async function GET(req: Request) {
  const url = new URL(req.url); const format = url.searchParams.get("format") ?? "json";
  if (!(await currentUser())) return NextResponse.json({ error: "sign in required" }, { status: 401 });
  const pid = await activeProfileId(); const profile = await getProfile(pid);
  if (!profile) return NextResponse.json({ error: "no profile" }, { status: 404 });
  const events = await listEvents(pid);
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = ["id,kind,occurredAt,createdAt,payload", ...events.map((e) => `${e.id},${e.kind},${e.occurredAt},${e.createdAt},${esc(JSON.stringify(e.payload))}`)];
    return new NextResponse(lines.join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="pygmalion-${profile.name.toLowerCase()}-${stamp}.csv"` } });
  }
  const body = { version: 1, exportedAt: new Date().toISOString(), profile, events: events.map((e) => ({ kind: e.kind, occurredAt: e.occurredAt, createdAt: e.createdAt, payload: e.payload })), photos: await listPhotos(pid) };
  return new NextResponse(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="pygmalion-${profile.name.toLowerCase()}-${stamp}.json"` } });
}
