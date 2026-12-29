"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { claimUnownedProfiles, countUsers, createUser, findUserByEmail } from "@/db/repo";
import { hashPassword, passwordProblem, verifyPassword } from "@/auth/password";
import { authRequired, endSession, signupPolicy, startSession } from "@/auth/session";
import { clearLimit, rateLimited } from "@/auth/ratelimit";

const email = z.string().trim().toLowerCase().email().max(254);
const safeNext = (v: FormDataEntryValue | null) => (typeof v === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : "/");

async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local").slice(0, 64);
}

/** Can a new account be created right now? */
export async function signupOpen(): Promise<boolean> {
  const policy = signupPolicy();
  if (policy === "open") return true;
  if (policy === "closed") return false;
  return (await countUsers()) === 0;
}

export async function signUp(fd: FormData) {
  if (!authRequired()) redirect("/");
  const next = safeNext(fd.get("next"));
  if (!(await signupOpen())) redirect("/sign-in?error=closed");
  const parsedEmail = email.safeParse(fd.get("email"));
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  const password = String(fd.get("password") ?? "");
  if (!parsedEmail.success) redirect("/sign-up?error=email");
  if (!name) redirect("/sign-up?error=name");
  const problem = passwordProblem(password);
  if (problem) redirect("/sign-up?error=" + encodeURIComponent(problem));
  if (rateLimited("signup:" + (await clientKey()), 5, 60 * 60_000)) redirect("/sign-up?error=slow");
  if (await findUserByEmail(parsedEmail.data)) redirect("/sign-up?error=exists");
  const first = (await countUsers()) === 0;
  const user = await createUser(parsedEmail.data, name, await hashPassword(password));
  if (first) await claimUnownedProfiles(user.id);
  await startSession(user.id);
  redirect(next);
}

export async function signIn(fd: FormData) {
  if (!authRequired()) redirect("/");
  const next = safeNext(fd.get("next"));
  const fail: (code: string) => never = (code) => redirect(`/sign-in?error=${code}` + (next !== "/" ? `&next=${encodeURIComponent(next)}` : ""));
  const parsedEmail = email.safeParse(fd.get("email"));
  const password = String(fd.get("password") ?? "");
  if (!parsedEmail.success || !password) fail("invalid");
  const key = "signin:" + (await clientKey()) + ":" + parsedEmail.data;
  if (rateLimited(key)) fail("slow");
  const user = await findUserByEmail(parsedEmail.data);
  // Always run a verification so a missing account costs the same time as a wrong password.
  const ok = await verifyPassword(password, user?.passwordHash ?? "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!user || !ok) fail("invalid");
  clearLimit(key);
  await startSession(user.id);
  redirect(next);
}

export async function signOut() {
  if (!authRequired()) redirect("/");
  await endSession();
  redirect("/sign-in");
}
