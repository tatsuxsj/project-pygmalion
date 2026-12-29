import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "./client";
import { events, photos, profiles } from "./schema";
import type { BodyEvent, EventKind, PayloadOf, Profile } from "@/engine/types";

function rowToProfile(r: typeof profiles.$inferSelect): Profile {
  return {
    id: r.id, name: r.name, sex: r.sex as Profile["sex"], birthDate: String(r.birthDate), heightCm: r.heightCm,
    wristCm: r.wristCm, ankleCm: r.ankleCm, activity: r.activity as Profile["activity"], trainingAgeYears: r.trainingAgeYears,
    phase: r.phase as Profile["phase"], units: r.units as Profile["units"], scanCadenceDays: r.scanCadenceDays, targetBodyFatPct: r.targetBodyFatPct,
  };
}

export async function listProfiles(): Promise<Profile[]> {
  const db = await getDb();
  const rows = await db.select().from(profiles).orderBy(asc(profiles.id));
  return rows.map(rowToProfile);
}

export async function getProfile(id: number): Promise<Profile | null> {
  const db = await getDb();
  const rows = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
  return rows[0] ? rowToProfile(rows[0]) : null;
}

export async function upsertProfile(id: number, p: Omit<Profile, "id">): Promise<Profile> {
  const db = await getDb();
  await db.insert(profiles).values({ id, ...p, updatedAt: new Date() }).onConflictDoUpdate({ target: profiles.id, set: { ...p, updatedAt: new Date() } });
  return { id, ...p };
}

/** Next free profile id (profiles are few; ids are small integers). */
export async function nextProfileId(): Promise<number> {
  const db = await getDb();
  const [row] = await db.select({ m: sql<number>`coalesce(max(${profiles.id}), 0)` }).from(profiles);
  return Number(row?.m ?? 0) + 1;
}

export async function listEvents(profileId: number): Promise<BodyEvent[]> {
  const db = await getDb();
  const rows = await db.select().from(events).where(eq(events.profileId, profileId)).orderBy(asc(events.occurredAt), asc(events.id));
  return rows.map((r) => ({ id: r.id, kind: r.kind as EventKind, occurredAt: r.occurredAt.toISOString(), createdAt: r.createdAt.toISOString(), payload: r.payload as BodyEvent["payload"] }));
}

export async function appendEvent<K extends EventKind>(profileId: number, kind: K, occurredAt: Date, payload: PayloadOf<K>): Promise<BodyEvent<K>> {
  const db = await getDb();
  const [row] = await db.insert(events).values({ profileId, kind, occurredAt, payload }).returning();
  return { id: row.id, kind, occurredAt: row.occurredAt.toISOString(), createdAt: row.createdAt.toISOString(), payload };
}

export async function appendEvents(profileId: number, rows: Array<{ kind: EventKind; occurredAt: Date; payload: unknown }>): Promise<number> {
  if (!rows.length) return 0;
  const db = await getDb();
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(events).values(rows.slice(i, i + 500).map((r) => ({ profileId, kind: r.kind, occurredAt: r.occurredAt, payload: r.payload })));
  }
  return rows.length;
}

export async function deleteEvent(profileId: number, id: number): Promise<void> {
  const db = await getDb();
  await db.delete(events).where(and(eq(events.id, id), eq(events.profileId, profileId)));
}

/** Remove one profile's events and photos, and the profile row itself. */
export async function resetProfile(profileId: number): Promise<void> {
  const db = await getDb();
  await db.delete(events).where(eq(events.profileId, profileId));
  await db.delete(photos).where(eq(photos.profileId, profileId));
  await db.delete(profiles).where(eq(profiles.id, profileId));
}

// ---------- photos ----------
export interface PhotoMeta { id: number; takenAt: string; view: string; mime: string }
export async function listPhotos(profileId: number): Promise<PhotoMeta[]> {
  const db = await getDb();
  const rows = await db.select({ id: photos.id, takenAt: photos.takenAt, view: photos.view, mime: photos.mime }).from(photos).where(eq(photos.profileId, profileId)).orderBy(desc(photos.takenAt));
  return rows.map((r) => ({ id: r.id, takenAt: r.takenAt.toISOString(), view: r.view, mime: r.mime }));
}
export async function addPhoto(profileId: number, takenAt: Date, view: string, mime: string, bytes: Buffer): Promise<number> {
  const db = await getDb();
  const [row] = await db.insert(photos).values({ profileId, takenAt, view, mime, bytes }).returning({ id: photos.id });
  return row.id;
}
export async function getPhoto(profileId: number, id: number): Promise<{ mime: string; bytes: Buffer } | null> {
  const db = await getDb();
  const rows = await db.select({ mime: photos.mime, bytes: photos.bytes }).from(photos).where(and(eq(photos.id, id), eq(photos.profileId, profileId))).limit(1);
  return rows[0] ? { mime: rows[0].mime, bytes: Buffer.from(rows[0].bytes) } : null;
}
export async function deletePhoto(profileId: number, id: number): Promise<void> {
  const db = await getDb();
  await db.delete(photos).where(and(eq(photos.id, id), eq(photos.profileId, profileId)));
}
