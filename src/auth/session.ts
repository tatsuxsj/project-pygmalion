import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { claimAllProfiles, createSession, createUser, deleteSession, findUserByEmail, getSession, touchSession, type User } from "@/db/repo";
import { hashToken, newToken } from "./token";

export const SESSION_COOKIE = "pyg-session";
const TTL_MS = 30 * 86_400_000;
const RENEW_BELOW_MS = 15 * 86_400_000;

const cookieOpts = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: TTL_MS / 1000 });

/**
 * PYG_AUTH=required turns accounts on (hosted installs). Anything else is local mode: no sign-in,
 * one implicit owner for everything on this machine.
 */
export const authRequired = () => (process.env.PYG_AUTH ?? "off").toLowerCase() === "required";

const LOCAL_EMAIL = "local@pygmalion.local";
let localUserPromise: Promise<User> | undefined;
/** The implicit owner in local mode, created on first use; every profile is handed to it. */
function localUser(): Promise<User> {
  if (!localUserPromise) {
    localUserPromise = (async () => {
      const u = (await findUserByEmail(LOCAL_EMAIL)) ?? (await createUser(LOCAL_EMAIL, "You", "disabled"));
      await claimAllProfiles(u.id);
      return { id: u.id, email: u.email, name: u.name };
    })().catch((e) => { localUserPromise = undefined; throw e; });
  }
  return localUserPromise;
}

/** The signed-in user for this request, memoised per request. Null when signed out or the session has expired. */
export const currentUser = cache(async (): Promise<User | null> => {
  if (!authRequired()) return localUser();
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await getSession(hashToken(token));
  if (!s) return null;
  if (s.expiresAt.getTime() - Date.now() < RENEW_BELOW_MS) {
    // Sliding expiry: extend quietly while the user keeps coming back. Cookie writes are only legal in actions and route handlers, so just extend the row.
    await touchSession(hashToken(token), new Date(Date.now() + TTL_MS)).catch(() => undefined);
  }
  return s.user;
});

/** For pages and server actions: the user, or a redirect to sign-in. */
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/sign-in");
  return u;
}

/** Start a session for a user and set the cookie. Call from a server action or route handler. */
export async function startSession(userId: number): Promise<void> {
  const token = newToken();
  const h = await headers();
  await createSession(hashToken(token), userId, new Date(Date.now() + TTL_MS), h.get("user-agent")?.slice(0, 200) ?? null);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, cookieOpts());
}

/** End the current session and clear the cookie. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(hashToken(token)).catch(() => undefined);
  jar.set(SESSION_COOKIE, "", { ...cookieOpts(), maxAge: 0 });
}

/** Registration policy from PYG_SIGNUP: "open", "closed", or (default) open only until the first account exists. */
export function signupPolicy(): "open" | "closed" | "first" {
  const v = (process.env.PYG_SIGNUP ?? "first").toLowerCase();
  return v === "open" ? "open" : v === "closed" ? "closed" : "first";
}
