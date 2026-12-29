import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb } from "./client";
import { events, photos, profiles, sessions, users } from "./schema";
import type { BodyEvent, EventKind, PayloadOf, Profile } from "@/engine/types";

function rowToProfile(r: typeof profiles.$inferSelect): Profile {
  return {
    id: r.id, name: r.name, sex: r.sex as Profile["sex"], birthDate: String(r.birthDate), heightCm: r.heightCm,
    wristCm: r.wristCm, ankleCm: r.ankleCm, activity: r.activity as Profile["activity"], trainingAgeYears: r.trainingAgeYears,
    phase: r.phase as Profile["phase"], units: r.units as Profile["units"], scanCadenceDays: r.scanCadenceDays, targetBodyFatPct: r.targetBodyFatPct,
  };
}

/** Profiles owned by one account, oldest first. */
export async function listProfiles(userId: number): Promise<Profile[]> {
  const db = await getDb();
  const rows = await db.select().from(profiles).where(eq(profiles.userId, userId)).orderBy(asc(profiles.id));
  return rows.map(rowToProfile);
}

/** One profile; with userId, only if that account owns it. */
export async function getProfile(id: number, userId?: number): Promise<Profile | null> {
  const db = await getDb();
  const where = userId == null ? eq(profiles.id, id) : and(eq(profiles.id, id), eq(profiles.userId, userId));
  const rows = await db.select().from(profiles).where(where).limit(1);
  return rows[0] ? rowToProfile(rows[0]) : null;
}

/**
 * Create or update a profile. An existing row is only updated when it belongs to userId
 * (or is unowned, for the seed script), so two accounts can never overwrite each other.
 */
export async function upsertProfile(id: number, p: Omit<Profile, "id">, userId: number | null = null): Promise<Profile> {
  const db = await getDb();
  const owned = userId == null ? isNull(profiles.userId) : sql`${profiles.userId} = ${userId} OR ${profiles.userId} IS NULL`;
  const rows = await db.insert(profiles).values({ id, userId, ...p, updatedAt: new Date() })
    .onConflictDoUpdate({ target: profiles.id, set: { ...p, userId, updatedAt: new Date() }, setWhere: owned })
    .returning({ id: profiles.id });
  if (!rows.length) throw new Error("That profile belongs to another account.");
  return { id, ...p };
}

/** Local mode: one implicit owner, so every profile on this machine belongs to it. */
export async function claimAllProfiles(userId: number): Promise<void> {
  const db = await getDb();
  await db.update(profiles).set({ userId }).where(sql`${profiles.userId} IS DISTINCT FROM ${userId}`);
}

/** Give every unowned profile (seeded before accounts existed) to one account. */
export async function claimUnownedProfiles(userId: number): Promise<number> {
  const db = await getDb();
  const rows = await db.update(profiles).set({ userId }).where(isNull(profiles.userId)).returning({ id: profiles.id });
  return rows.length;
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

// ---------- accounts and sessions ----------
export interface User { id: number; email: string; name: string }
const rowToUser = (r: { id: number; email: string; name: string }): User => ({ id: r.id, email: r.email, name: r.name });

export async function countUsers(): Promise<number> {
  const db = await getDb();
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(users);
  return Number(row?.n ?? 0);
}

export async function findUserByEmail(email: string): Promise<(User & { passwordHash: string }) | null> {
  const db = await getDb();
  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return rows[0] ? { ...rowToUser(rows[0]), passwordHash: rows[0].passwordHash } : null;
}

export async function createUser(email: string, name: string, passwordHash: string): Promise<User> {
  const db = await getDb();
  const [row] = await db.insert(users).values({ email, name, passwordHash }).returning();
  return rowToUser(row);
}

export async function createSession(id: string, userId: number, expiresAt: Date, userAgent: string | null): Promise<void> {
  const db = await getDb();
  await db.insert(sessions).values({ id, userId, expiresAt, userAgent });
}

/** The live session and its user, or null when the id is unknown or expired. */
export async function getSession(id: string): Promise<{ user: User; expiresAt: Date } | null> {
  const db = await getDb();
  const rows = await db.select({ u: users, expiresAt: sessions.expiresAt }).from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date()))).limit(1);
  return rows[0] ? { user: rowToUser(rows[0].u), expiresAt: rows[0].expiresAt } : null;
}

export async function touchSession(id: string, expiresAt: Date): Promise<void> {
  const db = await getDb();
  await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.id, id));
}

export async function deleteUserSessions(userId: number): Promise<void> {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
