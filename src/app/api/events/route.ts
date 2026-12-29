import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { appendEvent, getProfile } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { currentUser } from "@/auth/session";
import { parseEvent, type Fields } from "@/lib/parse";
import type { EventKind, PayloadOf } from "@/engine/types";

/** Sync endpoint for the offline queue: a JSON array of { kind, fields } entries captured from the log forms. */
export async function POST(req: Request) {
  if (!(await currentUser())) return NextResponse.json({ error: "sign in required" }, { status: 401 });
  const pid = await activeProfileId(); const profile = await getProfile(pid);
  if (!profile) return NextResponse.json({ error: "no profile" }, { status: 409 });
  const body = (await req.json()) as { items?: Array<{ kind: EventKind; fields: Fields }> };
  const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
  const saved: number[] = []; const failed: Array<{ index: number; error: string }> = [];
  for (let i = 0; i < items.length; i++) {
    try {
      const e = parseEvent(items[i].kind, items[i].fields ?? {}, profile.units);
      const row = await appendEvent(pid, e.kind, e.occurredAt, e.payload as PayloadOf<EventKind>);
      saved.push(row.id);
    } catch (err) { failed.push({ index: i, error: err instanceof Error ? err.message : String(err) }); }
  }
  revalidatePath("/"); revalidatePath("/history"); revalidatePath("/scans");
  return NextResponse.json({ saved, failed });
}
