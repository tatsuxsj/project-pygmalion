"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appendEvent, deleteEvent, getProfile, resetAll, upsertProfile } from "@/db/repo";
import { seedExample } from "@/db/seed";
import type { CheckInPayload, MeasurementPayload, WeighInPayload } from "@/engine/types";
import { parseLengthToCm } from "@/engine/units";
import { formToFields, parseCheckIn, parseMeasurement, parseWeighIn } from "@/lib/parse";

const num = (v: FormDataEntryValue | null) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() ? v.trim() : null);

const profileSchema = z.object({
  name: z.string().min(1).max(60),
  sex: z.enum(["male", "female"]),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  heightCm: z.number().min(100).max(250),
  wristCm: z.number().min(10).max(30).nullable(),
  ankleCm: z.number().min(14).max(40).nullable(),
  activity: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
  trainingAgeYears: z.number().min(0).max(60),
  phase: z.enum(["cut", "maintain", "bulk", "recomp"]),
  units: z.enum(["imperial", "metric"]),
  scanCadenceDays: z.number().int().min(7).max(120),
  targetBodyFatPct: z.number().min(3).max(60).nullable(),
});

export async function saveProfile(fd: FormData) {
  const units = (str(fd.get("units")) ?? "imperial") as "imperial" | "metric";
  const heightCm = units === "imperial"
    ? (num(fd.get("heightFt")) ?? 0) * 30.48 + (num(fd.get("heightIn")) ?? 0) * 2.54
    : num(fd.get("heightCm")) ?? 0;
  const parsed = profileSchema.parse({
    name: str(fd.get("name")) ?? "You",
    sex: str(fd.get("sex")),
    birthDate: str(fd.get("birthDate")),
    heightCm,
    wristCm: parseLengthToCm(str(fd.get("wrist")), units),
    ankleCm: parseLengthToCm(str(fd.get("ankle")), units),
    activity: str(fd.get("activity")),
    trainingAgeYears: num(fd.get("trainingAgeYears")) ?? 0,
    phase: str(fd.get("phase")),
    units,
    scanCadenceDays: num(fd.get("scanCadenceDays")) ?? 28,
    targetBodyFatPct: num(fd.get("targetBodyFatPct")),
  });
  await upsertProfile(parsed);
  revalidatePath("/");
  redirect("/");
}

export async function logWeighIn(fd: FormData) {
  const profile = await getProfile();
  const e = parseWeighIn(formToFields(fd), profile?.units ?? "imperial");
  await appendEvent(e.kind, e.occurredAt, e.payload as WeighInPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=weigh_in");
}

export async function logMeasurement(fd: FormData) {
  const profile = await getProfile();
  const e = parseMeasurement(formToFields(fd), profile?.units ?? "imperial");
  await appendEvent(e.kind, e.occurredAt, e.payload as MeasurementPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=measurement");
}

export async function logCheckIn(fd: FormData) {
  const e = parseCheckIn(formToFields(fd));
  await appendEvent(e.kind, e.occurredAt, e.payload as CheckInPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=check_in");
}

export async function removeEvent(fd: FormData) {
  const id = num(fd.get("id"));
  if (id != null) await deleteEvent(id);
  revalidatePath("/"); revalidatePath("/history");
}

export async function loadExampleData() {
  await resetAll();
  await seedExample();
  revalidatePath("/"); revalidatePath("/history");
  redirect("/");
}

export async function clearAllData() {
  await resetAll();
  revalidatePath("/"); revalidatePath("/history");
  redirect("/profile");
}
