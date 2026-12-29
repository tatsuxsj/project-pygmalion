"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appendEvent, deleteEvent, getProfile, resetAll, upsertProfile } from "@/db/repo";
import { seedExample } from "@/db/seed";
import { GIRTHS, SKINFOLDS, type Girth, type MeasurementPayload, type Skinfold } from "@/engine/types";
import { parseLengthToCm, parseMassToKg } from "@/engine/units";

const num = (v: FormDataEntryValue | null) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: FormDataEntryValue | null) => (typeof v === "string" && v.trim() ? v.trim() : null);
function when(fd: FormData): Date {
  const d = str(fd.get("occurredAt"));
  const t = d ? new Date(d) : new Date();
  return Number.isNaN(t.getTime()) ? new Date() : t;
}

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
  const units = profile?.units ?? "imperial";
  const kg = parseMassToKg(str(fd.get("weight")), units);
  if (kg == null || kg < 25 || kg > 350) throw new Error("Enter a weight between 55 and 770 lb (25 and 350 kg).");
  await appendEvent("weigh_in", when(fd), { weightKg: +kg.toFixed(2), source: "manual" });
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=weigh_in");
}

export async function logMeasurement(fd: FormData) {
  const profile = await getProfile();
  const units = profile?.units ?? "imperial";
  const girthsCm: Partial<Record<Girth, number>> = {};
  for (const g of GIRTHS) { const v = parseLengthToCm(str(fd.get(g)), units); if (v != null && v > 0) girthsCm[g] = +v.toFixed(2); }
  const skinfoldsMm: Partial<Record<Skinfold, number>> = {};
  for (const s of SKINFOLDS) { const v = num(fd.get(`sf_${s}`)); if (v != null && v > 0) skinfoldsMm[s] = v; }
  const bia = num(fd.get("biaBodyFatPct"));
  if (!Object.keys(girthsCm).length && !Object.keys(skinfoldsMm).length && bia == null) throw new Error("Enter at least one measurement.");
  const payload: MeasurementPayload = { girthsCm };
  if (Object.keys(skinfoldsMm).length) payload.skinfoldsMm = skinfoldsMm;
  if (bia != null) payload.biaBodyFatPct = bia;
  const note = str(fd.get("note")); if (note) payload.note = note;
  await appendEvent("measurement", when(fd), payload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=measurement");
}

export async function logCheckIn(fd: FormData) {
  const payload: Record<string, unknown> = {};
  const feel = num(fd.get("feel")); if (feel) payload.feel = feel;
  const training = str(fd.get("training")); if (training) payload.training = training;
  const nutrition = str(fd.get("nutrition")); if (nutrition) payload.nutrition = nutrition;
  for (const k of ["sleepHours", "restingHr", "systolic", "diastolic"]) { const v = num(fd.get(k)); if (v != null) payload[k] = v; }
  const note = str(fd.get("note")); if (note) payload.note = note;
  if (!Object.keys(payload).length) throw new Error("Enter at least one field.");
  await appendEvent("check_in", when(fd), payload);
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
