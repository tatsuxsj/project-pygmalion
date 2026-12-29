import { customType, date, index, integer, jsonb, pgTable, real, serial, text, timestamp } from "drizzle-orm/pg-core";

const customBytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType() { return "bytea"; },
  toDriver(value: Buffer) { return value; },
  fromDriver(value: Buffer | Uint8Array) { return Buffer.isBuffer(value) ? value : Buffer.from(value); },
});

/** Accounts. One account owns one or more profiles (a household, a coach's roster). */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Server-side sessions. The id is the SHA-256 of the cookie token, so a database leak does not leak live cookies. */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  userAgent: text("user_agent"),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const profiles = pgTable("profiles", {
  id: integer("id").primaryKey(),
  userId: integer("user_id"),
  name: text("name").notNull(),
  sex: text("sex").notNull(),
  birthDate: date("birth_date").notNull(),
  heightCm: real("height_cm").notNull(),
  wristCm: real("wrist_cm"),
  ankleCm: real("ankle_cm"),
  activity: text("activity").notNull(),
  trainingAgeYears: real("training_age_years").notNull().default(0),
  phase: text("phase").notNull(),
  units: text("units").notNull(),
  scanCadenceDays: integer("scan_cadence_days").notNull().default(28),
  targetBodyFatPct: real("target_body_fat_pct"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Append-only log. Every weigh-in, measurement and check-in is a row; nothing is updated in place. */
export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().default(1),
  kind: text("kind").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  payload: jsonb("payload").notNull(),
}, (t) => [index("events_occurred_idx").on(t.occurredAt), index("events_profile_idx").on(t.profileId)]);

export const photos = pgTable("photos", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().default(1),
  takenAt: timestamp("taken_at", { withTimezone: true }).notNull(),
  view: text("view").notNull(),
  mime: text("mime").notNull(),
  bytes: customBytea("bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ENSURE_SQL = `
CREATE TABLE IF NOT EXISTS profiles (
  id integer PRIMARY KEY,
  name text NOT NULL,
  sex text NOT NULL,
  birth_date date NOT NULL,
  height_cm real NOT NULL,
  wrist_cm real,
  ankle_cm real,
  activity text NOT NULL,
  training_age_years real NOT NULL DEFAULT 0,
  phase text NOT NULL,
  units text NOT NULL,
  scan_cadence_days integer NOT NULL DEFAULT 28,
  target_body_fat_pct real,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS events (
  id serial PRIMARY KEY,
  kind text NOT NULL,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS events_occurred_idx ON events (occurred_at);
ALTER TABLE events ADD COLUMN IF NOT EXISTS profile_id integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS events_profile_idx ON events (profile_id);
CREATE TABLE IF NOT EXISTS photos (
  id serial PRIMARY KEY,
  profile_id integer NOT NULL DEFAULT 1,
  taken_at timestamptz NOT NULL,
  view text NOT NULL,
  mime text NOT NULL,
  bytes bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS photos_profile_idx ON photos (profile_id, taken_at);
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id integer NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_agent text
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS user_id integer;
CREATE INDEX IF NOT EXISTS profiles_user_idx ON profiles (user_id)
`;
