import { date, index, integer, jsonb, pgTable, real, serial, text, timestamp } from "drizzle-orm/pg-core";

export const profiles = pgTable("profiles", {
  id: integer("id").primaryKey(),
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
  kind: text("kind").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  payload: jsonb("payload").notNull(),
}, (t) => [index("events_occurred_idx").on(t.occurredAt)]);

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
`;
