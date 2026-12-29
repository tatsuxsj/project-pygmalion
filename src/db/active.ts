import { cookies } from "next/headers";
import { getProfile, listProfiles, nextProfileId } from "./repo";
import { requireUser } from "@/auth/session";
import type { Profile } from "@/engine/types";

export const PROFILE_COOKIE = "pyg-profile";

/**
 * The profile the signed-in user is viewing: the cookie if it points at one of their profiles,
 * else their first profile, else a fresh id for the profile they are about to create.
 * Redirects to sign-in when nobody is signed in.
 */
export async function activeProfileId(): Promise<number> {
  const user = await requireUser();
  const jar = await cookies();
  const raw = jar.get(PROFILE_COOKIE)?.value;
  const id = raw ? Number(raw) : NaN;
  if (Number.isInteger(id) && id > 0) { const p = await getProfile(id, user.id); if (p) return id; }
  const all = await listProfiles(user.id);
  return all[0]?.id ?? nextProfileId();
}

export async function activeProfile(): Promise<Profile | null> {
  return getProfile(await activeProfileId());
}
