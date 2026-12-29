"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cookies } from "next/headers";
import { addPhoto, appendEvent, appendEvents, deleteEvent, deletePhoto, getProfile, listEvents, nextProfileId, resetProfile, upsertProfile } from "@/db/repo";
import { PROFILE_COOKIE, activeProfileId } from "@/db/active";
import { requireUser } from "@/auth/session";
import { seedExample } from "@/db/seed";
import type { CheckInPayload, MeasurementPayload, WeighInPayload } from "@/engine/types";
import { parseLengthToCm } from "@/engine/units";
import { formToFields, parseCheckIn, parseMeasurement, parseTest, parseWeighIn } from "@/lib/parse";
import { dedupe, dedupeExact, parseAppleHealth, parseCsv, parsePygmalionJson } from "@/lib/import";
import type { TestPayload } from "@/engine/types";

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
  const user = await requireUser();
  const id = await activeProfileId({ allowNew: true });
  await upsertProfile(id, parsed, user.id);
  revalidatePath("/");
  redirect("/");
}

export async function logWeighIn(fd: FormData) {
  const id = await activeProfileId(); const profile = await getProfile(id);
  const e = parseWeighIn(formToFields(fd), profile?.units ?? "imperial");
  await appendEvent(id, e.kind, e.occurredAt, e.payload as WeighInPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=weigh_in");
}

export async function logMeasurement(fd: FormData) {
  const id = await activeProfileId(); const profile = await getProfile(id);
  const e = parseMeasurement(formToFields(fd), profile?.units ?? "imperial");
  await appendEvent(id, e.kind, e.occurredAt, e.payload as MeasurementPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=measurement");
}

export async function logCheckIn(fd: FormData) {
  const id = await activeProfileId();
  const e = parseCheckIn(formToFields(fd));
  await appendEvent(id, e.kind, e.occurredAt, e.payload as CheckInPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=check_in");
}

export async function logTest(fd: FormData) {
  const id = await activeProfileId(); const profile = await getProfile(id);
  const e = parseTest(formToFields(fd), profile?.units ?? "imperial");
  await appendEvent(id, e.kind, e.occurredAt, e.payload as TestPayload);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/?logged=test");
}

export async function removeEvent(fd: FormData) {
  const pid = await activeProfileId();
  const id = num(fd.get("id"));
  if (id != null) await deleteEvent(pid, id);
  revalidatePath("/"); revalidatePath("/history");
}

export async function loadExampleData() {
  const user = await requireUser();
  const pid = await activeProfileId();
  await resetProfile(pid);
  await seedExample(pid, user.id);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/");
}

export async function clearAllData() {
  const pid = await activeProfileId();
  await resetProfile(pid);
  revalidatePath("/"); revalidatePath("/history");
  redirect("/profile");
}

export async function switchProfile(fd: FormData) {
  const user = await requireUser();
  const id = num(fd.get("id"));
  if (id != null && (await getProfile(id, user.id))) { const jar = await cookies(); jar.set(PROFILE_COOKIE, String(id), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" }); }
  revalidatePath("/");
  redirect("/");
}

export async function createProfile() {
  await requireUser();
  const id = await nextProfileId();
  const jar = await cookies(); jar.set(PROFILE_COOKIE, String(id), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/profile?new=1");
}

export async function uploadPhoto(fd: FormData) {
  const pid = await activeProfileId();
  const file = fd.get("photo");
  const view = str(fd.get("view")) ?? "front";
  const takenAt = (() => { const d = str(fd.get("takenAt")); const t = d ? new Date(d) : new Date(); return Number.isNaN(t.getTime()) ? new Date() : t; })();
  if (!(file instanceof File) || !file.size) throw new Error("Choose a photo.");
  if (file.size > 1_800_000) throw new Error("Photo is too large after resizing. Try again.");
  const mime = file.type || "image/jpeg";
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error("Use a JPEG, PNG or WebP photo.");
  await addPhoto(pid, takenAt, view, mime, Buffer.from(await file.arrayBuffer()));
  revalidatePath("/photos");
  redirect("/photos");
}

export async function removePhoto(fd: FormData) {
  const pid = await activeProfileId();
  const id = num(fd.get("id"));
  if (id != null) await deletePhoto(pid, id);
  revalidatePath("/photos");
}

export async function importFile(fd: FormData) {
  const pid = await activeProfileId(); const profile = await getProfile(pid);
  if (!profile) redirect("/profile");
  const file = fd.get("file"); let kind = str(fd.get("kind")) ?? "auto";
  if (!(file instanceof File) || !file.size) redirect("/import?error=" + encodeURIComponent("Choose a file."));
  if (file.size > 160 * 1024 * 1024) redirect("/import?error=" + encodeURIComponent("File is over 160 MB."));
  const text = await file.text();
  if (kind === "auto") kind = /^\s*\{/.test(text) ? "pygmalion" : /<HealthData\b/.test(text.slice(0, 5000)) || /<Record\b/.test(text.slice(0, 20000)) ? "apple" : "csv";
  let result;
  try {
    result = kind === "apple" ? parseAppleHealth(text) : kind === "pygmalion" ? parsePygmalionJson(text) : parseCsv(text, profile.units, file.name.replace(/\.[^.]+$/, "").toLowerCase().slice(0, 24) || "csv");
  } catch (e) { redirect("/import?error=" + encodeURIComponent(e instanceof Error ? e.message : "Could not read the file.")); }
  const existing = await listEvents(pid);
  const d = kind === "pygmalion" ? dedupeExact(result.rows, existing) : dedupe(result.rows, existing);
  const n = await appendEvents(pid, d.rows.map((r) => ({ kind: r.kind, occurredAt: r.occurredAt, payload: r.payload })));
  revalidatePath("/"); revalidatePath("/history"); revalidatePath("/scans");
  redirect(`/import?added=${n}&skipped=${d.skipped}&notes=${encodeURIComponent(result.notes.join(" "))}`);
}
