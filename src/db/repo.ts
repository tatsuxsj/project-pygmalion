import { asc, eq } from "drizzle-orm";
import { getDb } from "./client";
import { events, profiles } from "./schema";
import type { BodyEvent, EventKind, PayloadOf, Profile } from "@/engine/types";

const PROFILE_ID = 1;

function rowToProfile(r: typeof profiles.$inferSelect): Profile {
  return {
    id: r.id, name: r.name, sex: r.sex as Profile["sex"], birthDate: String(r.birthDate), heightCm: r.heightCm,
    wristCm: r.wristCm, ankleCm: r.ankleCm, activity: r.activity as Profile["activity"], trainingAgeYears: r.trainingAgeYears,
    phase: r.phase as Profile["phase"], units: r.units as Profile["units"], scanCadenceDays: r.scanCadenceDays, targetBodyFatPct: r.targetBodyFatPct,
  };
}

export async function getProfile(): Promise<Profile | null> {
  const db = await getDb();
  const rows = await db.select().from(profiles).where(eq(profiles.id, PROFILE_ID)).limit(1);
  return rows[0] ? rowToProfile(rows[0]) : null;
}

export async function upsertProfile(p: Omit<Profile, "id">): Promise<Profile> {
  const db = await getDb();
  const values = { id: PROFILE_ID, ...p, updatedAt: new Date() };
  await db.insert(profiles).values(values).onConflictDoUpdate({ target: profiles.id, set: { ...p, updatedAt: new Date() } });
  return { id: PROFILE_ID, ...p };
}

export async function listEvents(): Promise<BodyEvent[]> {
  const db = await getDb();
  const rows = await db.select().from(events).orderBy(asc(events.occurredAt), asc(events.id));
  return rows.map((r) => ({ id: r.id, kind: r.kind as EventKind, occurredAt: r.occurredAt.toISOString(), createdAt: r.createdAt.toISOString(), payload: r.payload as BodyEvent["payload"] }));
}

export async function appendEvent<K extends EventKind>(kind: K, occurredAt: Date, payload: PayloadOf<K>): Promise<BodyEvent<K>> {
  const db = await getDb();
  const [row] = await db.insert(events).values({ kind, occurredAt, payload }).returning();
  return { id: row.id, kind, occurredAt: row.occurredAt.toISOString(), createdAt: row.createdAt.toISOString(), payload };
}

export async function appendEvents(rows: Array<{ kind: EventKind; occurredAt: Date; payload: unknown }>): Promise<number> {
  if (!rows.length) return 0;
  const db = await getDb();
  await db.insert(events).values(rows.map((r) => ({ kind: r.kind, occurredAt: r.occurredAt, payload: r.payload })));
  return rows.length;
}

export async function deleteEvent(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(events).where(eq(events.id, id));
}

export async function resetAll(): Promise<void> {
  const db = await getDb();
  await db.delete(events);
  await db.delete(profiles);
}
